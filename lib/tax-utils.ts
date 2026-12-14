// lib/tax-utils.ts
//
// Surcharge, interest and validity date for a transfer tax due.
//
// Deadlines are counted in days from the notarial date:
//   day 60  – last day to pay without the 25% surcharge
//   day 90  – last day to pay without interest
//   day 120, 150, ... – each later day ends one more month of 2% interest (36 months / 72% max)
// A deadline that falls on a Saturday, Sunday or registered holiday moves to the
// next working day, and a payment made on that moved day is treated as on time.

import { HolidayRule, addDays, buildHolidayChecker, nextWorkingDay, startOfDay } from "./working-days";

export const SURCHARGE_RATE = 0.25;
export const INTEREST_RATE_PER_MONTH = 0.02;
export const MAX_INTEREST_MONTHS = 36;
export const SURCHARGE_DEADLINE_DAYS = 60;
export const INTEREST_START_DAYS = 90;
export const INTEREST_CYCLE_DAYS = 30;
export const MAX_INTEREST_LABEL = "MAXIMUM INTEREST REACHED";

export interface PenaltyResult {
    daysElapsed: number;
    surcharge: number;
    interest: number;
    /** Display string (M/D/YYYY), "MAXIMUM INTEREST REACHED" or "N/A". */
    validityDate: string;
    /** The same date as a Date, or null when there is none. */
    validityDateValue: Date | null;
    totalAmountDue: number;
}

export function roundMoney(value: number): number {
    const n = Number(value) || 0;
    // toPrecision(15) drops binary noise (2246654.325 is stored as …324999…) so halves round up.
    const cents = Number((Math.abs(n) * 100).toPrecision(15));
    return (Math.sign(n) * Math.round(cents)) / 100;
}

/** Day offsets (from the notarial date) at which a penalty bracket ends. */
function deadlineOffsets(): number[] {
    const offsets = [SURCHARGE_DEADLINE_DAYS, INTEREST_START_DAYS];
    for (let m = 1; m <= MAX_INTEREST_MONTHS; m++) {
        offsets.push(INTEREST_START_DAYS + m * INTEREST_CYCLE_DAYS);
    }
    return offsets;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function calculateTaxPenalties(
    taxDue: number,
    notarialDate: string | Date,
    referenceDate?: Date,
    holidays: HolidayRule[] = []
): PenaltyResult {
    const due = Number(taxDue) || 0;
    if (!notarialDate) {
        return { daysElapsed: 0, surcharge: 0, interest: 0, validityDate: "N/A", validityDateValue: null, totalAmountDue: roundMoney(due) };
    }

    const isHoliday = buildHolidayChecker(holidays);
    const start = startOfDay(new Date(notarialDate));
    const today = startOfDay(referenceDate ? new Date(referenceDate) : new Date());

    // Math.round absorbs the hour lost or gained on daylight-saving changes.
    const diff = Math.round((today.getTime() - start.getTime()) / MS_PER_DAY);
    const daysElapsed = diff > 0 ? diff : 0;

    const offsets = deadlineOffsets();
    const deadline = (offset: number) => nextWorkingDay(addDays(start, offset), isHoliday);

    // A payment between a deadline and its moved (next working day) date counts as on the deadline.
    let effectiveDays = daysElapsed;
    for (const offset of offsets) {
        if (offset < daysElapsed && today.getTime() <= deadline(offset).getTime()) {
            effectiveDays = offset;
            break;
        }
    }

    const surcharge = effectiveDays > SURCHARGE_DEADLINE_DAYS ? due * SURCHARGE_RATE : 0;
    const months = effectiveDays > INTEREST_START_DAYS
        ? Math.min(Math.ceil((effectiveDays - INTEREST_START_DAYS) / INTEREST_CYCLE_DAYS), MAX_INTEREST_MONTHS)
        : 0;
    const interest = due * INTEREST_RATE_PER_MONTH * months;

    let validityDate: string;
    let validityDateValue: Date | null;
    if (months >= MAX_INTEREST_MONTHS) {
        validityDate = MAX_INTEREST_LABEL;
        validityDateValue = null;
    } else {
        const nextOffset = offsets.find((o) => o >= effectiveDays) ?? offsets[offsets.length - 1];
        validityDateValue = deadline(nextOffset);
        validityDate = validityDateValue.toLocaleDateString("en-US").toUpperCase();
    }

    const roundedSurcharge = roundMoney(surcharge);
    const roundedInterest = roundMoney(interest);
    return {
        daysElapsed,
        surcharge: roundedSurcharge,
        interest: roundedInterest,
        validityDate,
        validityDateValue,
        totalAmountDue: roundMoney(due + roundedSurcharge + roundedInterest),
    };
}
