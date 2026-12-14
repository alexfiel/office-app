import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateTaxPenalties, MAX_INTEREST_LABEL } from "./tax-utils";
import { buildHolidayChecker, nextWorkingDay, toDateKey } from "./working-days";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const key = (d: Date | null) => (d ? toDateKey(d) : null);

describe("working days", () => {
    const isHoliday = buildHolidayChecker([
        { date: "2026-03-06" },
        { date: "2000-12-25", recurring: true },
    ]);
    it("keeps a working day", () => {
        assert.equal(toDateKey(nextWorkingDay(day(2026, 3, 4), isHoliday)), "2026-03-04");
    });
    it("moves Saturday and Sunday to Monday", () => {
        assert.equal(toDateKey(nextWorkingDay(day(2026, 3, 7), isHoliday)), "2026-03-09");
        assert.equal(toDateKey(nextWorkingDay(day(2026, 3, 8), isHoliday)), "2026-03-09");
    });
    it("moves a Friday holiday past the weekend", () => {
        assert.equal(toDateKey(nextWorkingDay(day(2026, 3, 6), isHoliday)), "2026-03-09");
    });
    it("recurring holidays apply every year", () => {
        assert.equal(isHoliday(day(2031, 12, 25)), true);
        assert.equal(isHoliday(day(2031, 12, 26)), false);
    });
});

describe("calculateTaxPenalties", () => {
    it("no penalties within 60 days; validity is day 60", () => {
        const r = calculateTaxPenalties(1000, "2026-01-01", day(2026, 1, 20));
        assert.equal(r.surcharge, 0);
        assert.equal(r.interest, 0);
        assert.equal(key(r.validityDateValue), "2026-03-02"); // day 60, a Monday
    });

    it("day 60 on a Saturday moves to Monday, and paying Monday is on time", () => {
        // 2026-01-06 + 60 days = Sat 2026-03-07
        const early = calculateTaxPenalties(1000, "2026-01-06", day(2026, 1, 10));
        assert.equal(key(early.validityDateValue), "2026-03-09");

        const monday = calculateTaxPenalties(1000, "2026-01-06", day(2026, 3, 9));
        assert.equal(monday.daysElapsed, 62);
        assert.equal(monday.surcharge, 0);

        const tuesday = calculateTaxPenalties(1000, "2026-01-06", day(2026, 3, 10));
        assert.equal(tuesday.surcharge, 250);
    });

    it("a registered local holiday on the due date moves it to the next working day", () => {
        // 2026-01-01 + 60 = Mon 2026-03-02, declared a local holiday
        const holidays = [{ date: "2026-03-02" }];
        const r = calculateTaxPenalties(1000, "2026-01-01", day(2026, 1, 20), holidays);
        assert.equal(key(r.validityDateValue), "2026-03-03");
        assert.equal(calculateTaxPenalties(1000, "2026-01-01", day(2026, 3, 3), holidays).surcharge, 0);
        assert.equal(calculateTaxPenalties(1000, "2026-01-01", day(2026, 3, 3)).surcharge, 250);
    });

    it("a holiday Friday plus the weekend moves the due date to Monday", () => {
        // 2026-01-05 + 60 = Fri 2026-03-06
        const holidays = [{ date: "2026-03-06" }];
        const r = calculateTaxPenalties(1000, "2026-01-05", day(2026, 3, 9), holidays);
        assert.equal(r.surcharge, 0);
    });

    it("day 90 on a Sunday: paying Monday adds surcharge but no interest", () => {
        // 2026-01-05 + 90 = Sun 2026-04-05
        const r = calculateTaxPenalties(1000, "2026-01-05", day(2026, 4, 6));
        assert.equal(r.surcharge, 250);
        assert.equal(r.interest, 0);
        assert.equal(key(r.validityDateValue), "2026-04-06");
    });

    it("interest month ends on day 120 (fixes the old one-day-early validity)", () => {
        const r = calculateTaxPenalties(1000, "2026-01-01", day(2026, 4, 11)); // day 100
        assert.equal(r.interest, 20);
        assert.equal(key(r.validityDateValue), "2026-05-01"); // day 120, a Friday

        const onDay120 = calculateTaxPenalties(1000, "2026-01-01", day(2026, 5, 1));
        assert.equal(onDay120.interest, 20);
        assert.equal(key(onDay120.validityDateValue), "2026-05-01");

        const onDay121 = calculateTaxPenalties(1000, "2026-01-01", day(2026, 5, 2));
        assert.equal(onDay121.interest, 40);
    });

    it("caps interest at 72% and reports maximum interest reached", () => {
        const r = calculateTaxPenalties(1000, "2020-01-01", day(2026, 1, 1));
        assert.equal(r.interest, 720);
        assert.equal(r.validityDate, MAX_INTEREST_LABEL);
        assert.equal(r.validityDateValue, null);
        assert.equal(r.totalAmountDue, 1970);
    });

    it("without a notarial date there is nothing to add", () => {
        const r = calculateTaxPenalties(500, "");
        assert.equal(r.totalAmountDue, 500);
        assert.equal(r.validityDate, "N/A");
    });
});
