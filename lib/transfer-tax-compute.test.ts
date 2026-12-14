import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    allocate,
    computeGroup,
    computePropertyShare,
    computeTransaction,
    groupKey,
} from "./transfer-tax-compute";

// Notarized today → no penalties, so these tests isolate the tax base rules.
const fresh = { notarialDate: "2026-12-01", asOf: new Date(2026, 11, 1) };
const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;

describe("allocate", () => {
    it("splits by weight and adds up exactly", () => {
        const parts = allocate(100, [1, 1, 1]);
        assert.equal(sum(parts), 100);
        assert.deepEqual(parts.slice().sort(), [33.33, 33.33, 33.34].sort());
    });
    it("splits equally when all weights are zero", () => {
        assert.deepEqual(allocate(1000, [0, 0]), [500, 500]);
    });
    it("returns nothing for no rows", () => {
        assert.deepEqual(allocate(10, []), []);
    });
});

describe("computeGroup – tax base is max(total MV, total consideration)", () => {
    it("Case A: sale of 2 properties, consideration higher than total MV", () => {
        // MV 100k + 400k, consideration 1M split by MV → 200k / 800k
        const g = computeGroup(
            [
                { marketValue: 100000, consideration: 200000 },
                { marketValue: 400000, consideration: 800000 },
            ],
            fresh
        );
        assert.equal(g.totalMarketValue, 500000);
        assert.equal(g.consideration, 1000000);
        assert.equal(g.taxBase, 1000000);
        assert.equal(g.basicTaxDue, 7500);
        assert.equal(sum(g.rows.map((r) => r.basicTaxDue)), 7500);
        assert.equal(sum(g.rows.map((r) => r.taxBase)), 1000000);
    });

    it("uses total MV when it is higher than consideration", () => {
        const g = computeGroup(
            [
                { marketValue: 900000, consideration: 720000 },
                { marketValue: 300000, consideration: 80000 },
            ],
            fresh
        );
        assert.equal(g.taxBase, 1200000);
        assert.equal(g.basicTaxDue, 9000);
    });

    it("Case B: ₱500 minimum applies once per group, not per property", () => {
        const g = computeGroup(
            [
                { marketValue: 20000, consideration: 0 },
                { marketValue: 30000, consideration: 0 },
            ],
            fresh
        );
        assert.equal(g.taxBase, 50000);
        assert.equal(g.basicTaxDue, 500);
        assert.equal(g.minimumApplied, true);
        assert.equal(sum(g.rows.map((r) => r.basicTaxDue)), 500);
        assert.equal(g.totalAmountDue, 500);
    });

    it("Case D: consideration survives when every MV is zero", () => {
        const g = computeGroup(
            [
                { marketValue: 0, consideration: 600000 },
                { marketValue: 0, consideration: 400000 },
            ],
            fresh
        );
        assert.equal(g.taxBase, 1000000);
        assert.equal(g.basicTaxDue, 7500);
    });

    it("computes penalties once on the group tax (100 days late: 25% + 1 month)", () => {
        const g = computeGroup(
            [
                { marketValue: 20000, consideration: 0 },
                { marketValue: 30000, consideration: 0 },
            ],
            { notarialDate: "2026-01-01", asOf: new Date(2026, 3, 11) } // day 100
        );
        assert.equal(g.basicTaxDue, 500);
        assert.equal(g.surcharge, 125);
        assert.equal(g.interest, 10);
        assert.equal(g.totalAmountDue, 635);
        assert.equal(sum(g.rows.map((r) => r.totalDue)), 635);
    });

    it("voided owes nothing", () => {
        const g = computeGroup([{ marketValue: 100000, consideration: 0 }], { ...fresh, voided: true });
        assert.equal(g.totalAmountDue, 0);
    });
});

describe("computeTransaction", () => {
    const rows = [
        { nt_transactiontype: "Sale", nt_transferror: "A", nt_transferee: "B", nt_marketvalue: 100000, nt_considerationvalue: 200000 },
        { nt_transactiontype: "Sale ", nt_transferror: "a", nt_transferee: "B", nt_marketvalue: 400000, nt_considerationvalue: 800000 },
        { nt_transactiontype: "Donation", nt_transferror: "B", nt_transferee: "C", nt_marketvalue: 20000, nt_considerationvalue: 0 },
    ];

    it("groups case- and space-insensitively and header = sum of groups", () => {
        const t = computeTransaction(rows, fresh);
        assert.equal(t.groups.length, 2);
        assert.equal(t.taxBase, 1020000);
        assert.equal(t.basicTaxDue, 7500 + 500);
        assert.equal(t.totalAmountDue, 8000);
        assert.equal(t.totalConsideration, 1000000);
    });

    it("groupKey ignores case and spacing", () => {
        assert.equal(groupKey(rows[0]), groupKey(rows[1]));
    });
});

describe("computePropertyShare", () => {
    const prop = { id: "p1", marketValue: 100000, area: 1000, lotNumber: "L1" };
    it("sale of a portion prorates by area", () => {
        const s = computePropertyShare(prop, "Sale", { saleScope: "Portion", suppliedArea: 250, newLotNumber: "L1-A" });
        assert.deepEqual(s, { marketValue: 25000, area: 250, lotNumber: "L1-A", undivided: false });
    });
    it("exchange prorates by area (same as partition)", () => {
        assert.equal(computePropertyShare(prop, "Exchange", { suppliedArea: 500 }).marketValue, 50000);
    });
    it("EJS takes the selected owners' share", () => {
        const s = computePropertyShare(prop, "Extrajudicial Settlement", { parsedOwners: ["a", "b", "c", "d"], selectedOwners: ["a"] });
        assert.equal(s.marketValue, 25000);
    });
    it("adjudication by percent", () => {
        const s = computePropertyShare(prop, "Adjudication", { adjudicationType: "Portion", portionType: "Percent", percentShare: 40 });
        assert.equal(s.marketValue, 40000);
        assert.equal(s.area, 400);
    });
    it("no share data keeps the whole property", () => {
        assert.equal(computePropertyShare(prop, "Sale", undefined).marketValue, 100000);
    });
});

import { parseShare, propertyInputError } from "./transfer-tax-compute";

describe("sale of an undivided share", () => {
    const prop = { id: "p1", marketValue: 300000, area: 900, lotNumber: "L1", taxdecnumber: "TD-1" };
    const shareSale = { saleScope: "Share", selectedOwners: ["JUAN"], shareFraction: "1/3" };

    it("taxes the vendor's share of the value and does not split the lot", () => {
        assert.deepEqual(computePropertyShare(prop, "Sale", shareSale), { marketValue: 100000, area: 300, lotNumber: "L1", undivided: true });
    });
    it("tax base is still the higher of share value and consideration", () => {
        const s = computePropertyShare(prop, "Sale", shareSale);
        const g = computeGroup([{ marketValue: s.marketValue, consideration: 150000 }], fresh);
        assert.equal(g.taxBase, 150000);
        assert.equal(g.basicTaxDue, 1125);
    });
    it("accepts percent and decimal shares", () => {
        assert.equal(computePropertyShare(prop, "Sale", { ...shareSale, shareFraction: "50%" }).marketValue, 150000);
        assert.equal(computePropertyShare(prop, "Sale", { ...shareSale, shareFraction: "0.25" }).marketValue, 75000);
    });
    it("requires vendors and a valid share", () => {
        assert.match(propertyInputError("Sale", prop, { ...shareSale, selectedOwners: [] })!, /Select the co-owner/);
        assert.match(propertyInputError("Sale", prop, { ...shareSale, shareFraction: "" })!, /Enter the share sold/);
        assert.match(propertyInputError("Sale", prop, { ...shareSale, shareFraction: "3/2" })!, /cannot be more than the whole/);
        assert.equal(propertyInputError("Sale", prop, shareSale), null);
    });
});

describe("parseShare", () => {
    it("reads fractions, decimals and percents", () => {
        assert.equal(parseShare("1/2"), 0.5);
        assert.equal(parseShare(" 1 / 4 "), 0.25);
        assert.equal(parseShare("0.5"), 0.5);
        assert.equal(parseShare("50%"), 0.5);
    });
    it("rejects code and junk", () => {
        assert.equal(parseShare("alert(1)"), 0);
        assert.equal(parseShare("1/0"), 0);
        assert.equal(parseShare(""), 0);
    });
});

describe("propertyInputError – required areas", () => {
    const prop = { id: "p1", marketValue: 100000, area: 1000, taxdecnumber: "TD-1" };
    it("Exchange and Partition need an area within the property's area", () => {
        assert.match(propertyInputError("Exchange", prop, { suppliedArea: 0 })!, /Enter the exchanged area for TD-1/);
        assert.match(propertyInputError("Partition", prop, undefined)!, /Enter the partitioned area/);
        assert.match(propertyInputError("Partition", prop, { suppliedArea: 1200 })!, /more than its area/);
        assert.match(propertyInputError("Exchange", { ...prop, area: 0 }, { suppliedArea: 10 })!, /no recorded area/);
        assert.equal(propertyInputError("Partition", prop, { suppliedArea: 1000 }), null);
    });
    it("Sale needs a scope, and a sold area for a portion", () => {
        assert.match(propertyInputError("Sale", prop, {})!, /Select a sale scope/);
        assert.match(propertyInputError("Sale", prop, { saleScope: "Portion", suppliedArea: 0 })!, /Enter the sold area/);
        assert.equal(propertyInputError("Sale", prop, { saleScope: "Whole" }), null);
    });
    it("other types have no per-property input to check here", () => {
        assert.equal(propertyInputError("Donation", prop, undefined), null);
    });
});

describe("adjudication", () => {
    const lot = { id: "x", marketValue: 196000, area: 350, lotNumber: "1427-C-2", taxdecnumber: "TD-9" };
    it("percent share is undivided: no split, same lot", () => {
        assert.deepEqual(
            computePropertyShare(lot, "Adjudication", { adjudicationType: "Portion", portionType: "Percent", percentShare: 40 }),
            { marketValue: 78400, area: 140, lotNumber: "1427-C-2", undivided: true }
        );
    });
    it("requires scope, compute-by, a valid percent and a valid area", () => {
        assert.match(propertyInputError("Adjudication", lot, { adjudicationType: "" })!, /Select the adjudication scope/);
        assert.match(propertyInputError("Adjudication", lot, { adjudicationType: "Portion" })!, /Percent Share or Area/);
        assert.match(propertyInputError("Adjudication", lot, { adjudicationType: "Portion", portionType: "Percent", percentShare: 0 })!, /Enter the percent share/);
        assert.match(propertyInputError("Adjudication", lot, { adjudicationType: "Portion", portionType: "Percent", percentShare: 150 })!, /more than 100%/);
        assert.match(propertyInputError("Adjudication", lot, { adjudicationType: "Portion", portionType: "Area", suppliedArea: 500, newLotNumber: "X" })!, /more than its area/);
        assert.equal(propertyInputError("Adjudication", lot, { adjudicationType: "Whole" }), null);
        assert.equal(propertyInputError("Adjudication", lot, { adjudicationType: "Portion", portionType: "Percent", percentShare: 40 }), null);
    });
    it("a split-off portion needs its own lot number", () => {
        const portion = { adjudicationType: "Portion", portionType: "Area", suppliedArea: 130 };
        assert.match(propertyInputError("Adjudication", lot, portion)!, /Enter the new lot number/);
        assert.match(propertyInputError("Adjudication", lot, { ...portion, newLotNumber: "1427-c-2" })!, /must differ from the original lot/);
        assert.equal(propertyInputError("Adjudication", lot, { ...portion, newLotNumber: "1427-C-2-A" }), null);
        // whole remaining area: one record, new lot number optional
        assert.equal(propertyInputError("Adjudication", lot, { ...portion, suppliedArea: 350 }), null);
    });
    it("same lot-number rule for Sale portions, Partition and Exchange", () => {
        assert.match(propertyInputError("Sale", lot, { saleScope: "Portion", suppliedArea: 100, newLotNumber: "1427-C-2" })!, /must differ/);
        assert.match(propertyInputError("Partition", lot, { suppliedArea: 100 })!, /Enter the new lot number/);
        assert.equal(propertyInputError("Exchange", lot, { suppliedArea: 100, newLotNumber: "1427-C-2-G" }), null);
    });
});
