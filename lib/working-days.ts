// lib/working-days.ts
//
// Pure working-day helpers shared by the browser and the server.
// A due date that falls on a Saturday, a Sunday or a registered holiday
// moves to the next working day.

/** A holiday as the calculators see it: plain data, safe to send to the browser. */
export interface HolidayRule {
    /** Calendar date, YYYY-MM-DD. */
    date: string;
    /** When true, the holiday repeats every year on the same month and day. */
    recurring?: boolean;
}

/** Local calendar key (YYYY-MM-DD) for a date. */
export function toDateKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

/** Midnight (local) copy of a date. */
export function startOfDay(d: Date): Date {
    const copy = new Date(d);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

export function addDays(d: Date, days: number): Date {
    const copy = new Date(d);
    copy.setDate(copy.getDate() + days);
    return copy;
}

export type HolidayChecker = (d: Date) => boolean;

/** Build a fast lookup from holiday rules. */
export function buildHolidayChecker(holidays: HolidayRule[] = []): HolidayChecker {
    const fixed = new Set<string>();
    const recurring = new Set<string>();
    for (const h of holidays) {
        if (!h?.date) continue;
        const key = h.date.slice(0, 10);
        if (h.recurring) recurring.add(key.slice(5)); // MM-DD
        else fixed.add(key);
    }
    return (d: Date) => {
        const key = toDateKey(d);
        return fixed.has(key) || recurring.has(key.slice(5));
    };
}

export function isWeekend(d: Date): boolean {
    const day = d.getDay();
    return day === 0 || day === 6;
}

export function isWorkingDay(d: Date, isHoliday: HolidayChecker): boolean {
    return !isWeekend(d) && !isHoliday(d);
}

/** The date itself when it is a working day, otherwise the next working day. */
export function nextWorkingDay(d: Date, isHoliday: HolidayChecker): Date {
    let current = startOfDay(d);
    // A year of consecutive non-working days is impossible; the cap only guards against bad data.
    for (let i = 0; i < 366 && !isWorkingDay(current, isHoliday); i++) {
        current = addDays(current, 1);
    }
    return current;
}
