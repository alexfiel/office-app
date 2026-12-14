"use server";

// Admin → Users: add, edit, reset passwords, disable / enable. Every change is checked against the
// safeguards in lib/user-admin.ts and written to UserAuditLog.

import bcrypt from "bcryptjs";
import { Prisma, type Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkUserChange, isRole, validateNewUser, validPassword, type UserChange } from "@/lib/user-admin";

type Result = { error?: string; success?: true };

export interface AdminUserRow {
    id: string;
    name: string;
    email: string;
    designation: string;
    role: string;
    isActive: boolean;
    mustChangePassword: boolean;
    createdAt: string;
}

export interface AuditRow {
    id: string;
    createdAt: string;
    action: string;
    userName: string | null;
    actorName: string | null;
    data: unknown;
}

/** The signed-in administrator, read from the database (not the session token). */
async function currentAdmin() {
    const session = await auth();
    if (!session?.user?.id) return null;
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, role: true, isActive: true } });
    return user?.role === "ADMIN" && user.isActive ? user : null;
}
const NOT_ADMIN = { error: "Only administrators can manage users." };

async function audit(userId: string, actorId: string, action: string, data?: Prisma.InputJsonValue) {
    await prisma.userAuditLog.create({ data: { userId, actorId, action, data } });
}

/** Refuses a role or status change that would break the safeguards; null when allowed. */
async function refuse(actorId: string, targetId: string, change: UserChange): Promise<string | null> {
    const target = await prisma.user.findUnique({ where: { id: targetId }, select: { role: true, isActive: true } });
    if (!target) return "User not found.";
    const activeAdmins = await prisma.user.count({ where: { role: "ADMIN", isActive: true } });
    return checkUserChange({ actorId, targetId, targetRole: target.role, targetActive: target.isActive, change, activeAdmins });
}

export async function listUsers(): Promise<{ error?: string; users?: AdminUserRow[]; audit?: AuditRow[] }> {
    if (!(await currentAdmin())) return NOT_ADMIN;
    const [users, logs] = await Promise.all([
        prisma.user.findMany({
            select: { id: true, name: true, email: true, designation: true, role: true, isActive: true, mustChangePassword: true, createdAt: true },
            orderBy: { createdAt: "desc" },
        }),
        prisma.userAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    const names = new Map(users.map((u) => [u.id, u.name]));
    return {
        users: users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() })),
        audit: logs.map((l) => ({
            id: l.id,
            createdAt: l.createdAt.toISOString(),
            action: l.action,
            userName: names.get(l.userId) ?? null,
            actorName: l.actorId ? names.get(l.actorId) ?? null : null,
            data: l.data,
        })),
    };
}

export async function createUser(input: { name: string; email: string; designation: string; role: string; password: string }): Promise<Result> {
    const admin = await currentAdmin();
    if (!admin) return NOT_ADMIN;
    const checked = validateNewUser(input);
    if ("error" in checked) return checked;
    const v = checked.value;

    const taken = await prisma.user.findFirst({ where: { email: { equals: v.email, mode: "insensitive" } }, select: { id: true } });
    if (taken) return { error: "A user with this email already exists." };
    try {
        const user = await prisma.user.create({
            data: {
                name: v.name,
                email: v.email,
                designation: v.designation,
                role: v.role as Role,
                password: await bcrypt.hash(v.password, 10),
                mustChangePassword: true,
            },
        });
        await audit(user.id, admin.id, "user.created", { email: v.email, role: v.role });
    } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "A user with this email already exists." };
        throw e;
    }
    revalidatePath("/admin/users");
    return { success: true };
}

export async function updateUser(id: string, input: { name?: string; designation?: string; role?: string }): Promise<Result> {
    const admin = await currentAdmin();
    if (!admin) return NOT_ADMIN;
    const before = await prisma.user.findUnique({ where: { id }, select: { name: true, designation: true, role: true } });
    if (!before) return { error: "User not found." };

    const data: { name?: string; designation?: string; role?: Role } = {};
    if (input.name !== undefined) {
        const name = input.name.trim();
        if (!name) return { error: "Enter a name." };
        if (name !== before.name) data.name = name;
    }
    if (input.designation !== undefined && input.designation.trim() !== before.designation) data.designation = input.designation.trim();
    if (input.role !== undefined && input.role !== before.role) {
        if (!isRole(input.role)) return { error: "Unknown role." };
        const why = await refuse(admin.id, id, { role: input.role });
        if (why) return { error: why };
        data.role = input.role as Role;
    }
    if (Object.keys(data).length === 0) return { success: true };

    await prisma.user.update({ where: { id }, data });
    const changes = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { from: before[k as keyof typeof before], to: v }]));
    await audit(id, admin.id, "user.updated", changes);
    revalidatePath("/admin/users");
    return { success: true };
}

export async function setUserActive(id: string, active: boolean): Promise<Result> {
    const admin = await currentAdmin();
    if (!admin) return NOT_ADMIN;
    const why = await refuse(admin.id, id, { isActive: active });
    if (why) return { error: why };
    await prisma.user.update({ where: { id }, data: { isActive: active } });
    await audit(id, admin.id, active ? "user.enabled" : "user.disabled");
    revalidatePath("/admin/users");
    return { success: true };
}

/** Sets a temporary password; the user must change it at their next sign-in. */
export async function resetUserPassword(id: string, password: string): Promise<Result> {
    const admin = await currentAdmin();
    if (!admin) return NOT_ADMIN;
    const bad = validPassword(password);
    if (bad) return { error: bad };
    const exists = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!exists) return { error: "User not found." };
    await prisma.user.update({ where: { id }, data: { password: await bcrypt.hash(password, 10), mustChangePassword: true } });
    await audit(id, admin.id, "user.password_reset");
    revalidatePath("/admin/users");
    return { success: true };
}
