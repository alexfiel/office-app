"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canManageSignatories } from "@/lib/signatories";
import type { HolidayRule } from "@/lib/working-days";

export type HolidayType = "REGULAR" | "SPECIAL" | "LOCAL";
const HOLIDAY_TYPES: HolidayType[] = ["REGULAR", "SPECIAL", "LOCAL"];

export interface HolidayItem {
    id: string;
    date: string; // YYYY-MM-DD
    name: string;
    type: HolidayType;
    recurring: boolean;
}

/** @db.Date values come back as UTC midnight: read the calendar day in UTC. */
const toKey = (d: Date) => d.toISOString().slice(0, 10);
const fromKey = (key: string) => new Date(`${key}T00:00:00.000Z`);
const isDateKey = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(fromKey(s).getTime());

/** Holiday rules for the tax calculators. Anyone signed in may read them. */
export async function getHolidayRules(): Promise<HolidayRule[]> {
    const rows = await prisma.holiday.findMany({ select: { date: true, recurring: true } });
    return rows.map((h) => ({ date: toKey(h.date), recurring: h.recurring }));
}

export async function listHolidays(): Promise<HolidayItem[]> {
    const session = await auth();
    if (!session?.user?.id) return [];
    const rows = await prisma.holiday.findMany({ orderBy: { date: "asc" } });
    return rows.map((h) => ({
        id: h.id,
        date: toKey(h.date),
        name: h.name,
        type: (HOLIDAY_TYPES.includes(h.type as HolidayType) ? h.type : "LOCAL") as HolidayType,
        recurring: h.recurring,
    }));
}

async function requireManager() {
    const session = await auth();
    if (!session?.user?.id) return { error: "Unauthorized. Please log in." } as const;
    const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
    if (!canManageSignatories(user?.role)) {
        return { error: "Only administrators and approvers can manage holidays." } as const;
    }
    return { userId: session.user.id } as const;
}

function validate(input: { date: string; name: string; type: string }) {
    if (!isDateKey(input.date)) return "Enter a valid date.";
    if (!input.name?.trim()) return "Enter the holiday name.";
    if (!HOLIDAY_TYPES.includes(input.type as HolidayType)) return "Choose a holiday type.";
    return null;
}

function revalidate() {
    revalidatePath("/settings");
    revalidatePath("/newTransferTax");
    revalidatePath("/viewTransferTaxList");
}

export async function createHoliday(input: { date: string; name: string; type: HolidayType; recurring: boolean }) {
    const who = await requireManager();
    if ("error" in who) return { error: who.error };
    const invalid = validate(input);
    if (invalid) return { error: invalid };

    const date = fromKey(input.date);
    const duplicate = await prisma.holiday.findFirst({ where: { date } });
    if (duplicate) return { error: `${input.date} is already registered as "${duplicate.name}".` };

    await prisma.holiday.create({
        data: {
            date,
            name: input.name.trim(),
            type: input.type,
            recurring: Boolean(input.recurring),
            createdBy: who.userId,
        },
    });
    revalidate();
    return { success: true };
}

export async function updateHoliday(id: string, input: { date: string; name: string; type: HolidayType; recurring: boolean }) {
    const who = await requireManager();
    if ("error" in who) return { error: who.error };
    const invalid = validate(input);
    if (invalid) return { error: invalid };

    const date = fromKey(input.date);
    const duplicate = await prisma.holiday.findFirst({ where: { date, NOT: { id } } });
    if (duplicate) return { error: `${input.date} is already registered as "${duplicate.name}".` };

    await prisma.holiday.update({
        where: { id },
        data: { date, name: input.name.trim(), type: input.type, recurring: Boolean(input.recurring) },
    });
    revalidate();
    return { success: true };
}

export async function deleteHoliday(id: string) {
    const who = await requireManager();
    if ("error" in who) return { error: who.error };
    await prisma.holiday.delete({ where: { id } });
    revalidate();
    return { success: true };
}
