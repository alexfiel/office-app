// lib/user-admin.ts
//
// Pure rules for Admin → Users (no database), so they can be tested on their own.
// The server side is lib/actions/user-admin-actions.ts.

export const ROLES = ["USER", "ADMIN", "APPROVER", "ISSUER", "LIQUIDATOR", "VALIDATOR"] as const;
export type RoleName = (typeof ROLES)[number];

export const MIN_PASSWORD = 8;
/** How often a signed-in session re-reads its account (disabled, role changed). */
export const RECHECK_MS = 60_000;

export type UserChange = { role?: string; isActive?: boolean };

/**
 * Why a change to an account is refused, or null when it is allowed: an admin cannot disable or
 * demote themselves, and there must always be at least one active administrator.
 */
export function checkUserChange(p: {
    actorId: string;
    targetId: string;
    targetRole: string;
    targetActive: boolean;
    change: UserChange;
    /** Active ADMIN accounts now, the target included when it is one. */
    activeAdmins: number;
}): string | null {
    const disabling = p.change.isActive === false && p.targetActive;
    const demoting = p.change.role !== undefined && p.change.role !== "ADMIN" && p.targetRole === "ADMIN";
    if (p.actorId === p.targetId) {
        if (disabling) return "You cannot disable your own account.";
        if (demoting) return "You cannot remove your own admin role.";
    }
    const losesActiveAdmin = p.targetRole === "ADMIN" && p.targetActive && (disabling || demoting);
    if (losesActiveAdmin && p.activeAdmins <= 1) return "There must be at least one active administrator.";
    return null;
}

export function validPassword(password: string): string | null {
    return password.length >= MIN_PASSWORD ? null : `The password must have at least ${MIN_PASSWORD} characters.`;
}

export function isRole(role: string): role is RoleName {
    return (ROLES as readonly string[]).includes(role);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateNewUser(input: { name: string; email: string; designation: string; role: string; password: string }):
    | { error: string }
    | { value: { name: string; email: string; designation: string; role: RoleName; password: string } } {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const designation = input.designation.trim();
    if (!name) return { error: "Enter a name." };
    if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
    if (!isRole(input.role)) return { error: "Unknown role." };
    const bad = validPassword(input.password);
    if (bad) return { error: bad };
    return { value: { name, email, designation, role: input.role, password: input.password } };
}

export function needsRecheck(checkedAt: number | undefined, now: number): boolean {
    return checkedAt === undefined || now - checkedAt >= RECHECK_MS;
}
