// lib/transfer-tax-compute.ts
//
// The single source of truth for the new transfer tax computation.
// Used by the computation page (preview), the server actions (save, edit,
// recompute, payment) and the reports, so they can never disagree.
//
// Rule, per transaction group (same deed, type, transferor and transferee):
//   tax base   = max(total market value of all properties, total consideration)
//   basic tax  = tax base × 0.75%, with the ₱500 minimum applied ONCE per group
//   penalties  = computed once on the group's basic tax
// Amounts shown per property are allocations of the group amounts (by market
// value) that add up exactly to the group totals; they are never computed
// property by property.

import { calculateTaxPenalties, roundMoney } from "./tax-utils";
import type { HolidayRule } from "./working-days";

export const TRANSFER_TAX_RATE = 0.0075;
export const MIN_TRANSFER_TAX = 500;

// ---------------------------------------------------------------------------
// Property share (how much of a property's market value is being transferred)
// ---------------------------------------------------------------------------

export interface CartProperty {
    id: string;
    marketValue: number | string;
    area?: number | string | null;
    lotNumber?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PropertyShareData = Record<string, any> | null | undefined;

export interface PropertyShare {
    marketValue: number;
    /** Area transferred (for a share sale: the area equivalent of the share). */
    area: number;
    lotNumber: string;
    /** True for a sale of an undivided share: co-ownership, so the property record is not split. */
    undivided: boolean;
}

const OWNER_SHARE_TYPES = ["Extrajudicial Settlement", "Donation", "Waiver of Rights"];
const AREA_SHARE_TYPES = ["Partition", "Exchange"];

function byArea(marketValue: number, area: number, suppliedArea: number): number {
    return suppliedArea > 0 && area > 0 ? (marketValue / area) * suppliedArea : 0;
}

/** Market value, area and lot number actually transferred for one property. */
export function computePropertyShare(
    property: CartProperty,
    transactionType: string,
    pData: PropertyShareData
): PropertyShare {
    const fullValue = Number(property.marketValue) || 0;
    const fullArea = Number(property.area) || 0;
    let marketValue = fullValue;
    let area = fullArea;
    let lotNumber = property.lotNumber || "";
    let undivided = false;

    if (!pData) return { marketValue, area, lotNumber, undivided };

    const supplied = Number(pData.suppliedArea) || 0;
    const takeArea = () => {
        marketValue = byArea(fullValue, fullArea, supplied);
        if (supplied > 0 && fullArea > 0) area = supplied;
        if (pData.newLotNumber) lotNumber = pData.newLotNumber;
    };

    if (OWNER_SHARE_TYPES.includes(transactionType)) {
        const totalOwners = pData.parsedOwners?.length || 0;
        const selected = pData.selectedOwners?.length || 0;
        if (totalOwners > 0) marketValue = selected > 0 ? (fullValue / totalOwners) * selected : 0;
    } else if (AREA_SHARE_TYPES.includes(transactionType)) {
        takeArea();
    } else if (transactionType === "Adjudication") {
        if (pData.adjudicationType === "Whole") {
            // 100%
        } else if (pData.adjudicationType === "Portion" && pData.portionType === "Percent") {
            // A percent share is an undivided share of the same lot: no new lot, no split.
            const pct = Math.min(Number(pData.percentShare) || 0, 100);
            marketValue = fullValue * (pct / 100);
            area = fullArea * (pct / 100);
            undivided = true;
        } else if (pData.adjudicationType === "Portion" && pData.portionType === "Area") {
            takeArea();
        } else {
            marketValue = 0;
        }
    } else if (transactionType === "Sale") {
        if (pData.saleScope === "Whole") {
            // 100%
        } else if (pData.saleScope === "Portion") {
            takeArea();
        } else if (pData.saleScope === "Share") {
            // The vendor's undivided share (e.g. 1/3): value and area in proportion, no new lot.
            const share = Math.min(parseShare(pData.shareFraction), 1);
            marketValue = fullValue * share;
            area = fullArea * share;
            undivided = true;
        } else {
            marketValue = 0;
        }
    }

    return { marketValue, area, lotNumber, undivided };
}

/**
 * Parse a share safely: "1/3", "0.5", "50%" or 1. Returns 0 for anything else (never evaluates code).
 */
export function parseShare(value: unknown): number {
    if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : 0;
    const s = String(value ?? "").trim().replace(/\s+/g, "");
    let n = NaN;
    const fraction = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
    const percent = /^(\d+(?:\.\d+)?)%$/.exec(s);
    if (fraction) n = Number(fraction[2]) > 0 ? Number(fraction[1]) / Number(fraction[2]) : NaN;
    else if (percent) n = Number(percent[1]) / 100;
    else if (/^\d+(?:\.\d+)?$/.test(s)) n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : 0;
}

type ValidatedProperty = CartProperty & { taxdecnumber?: string | null };

/** The area entered for a property must be more than 0 and no more than its recorded area. */
export function requiredAreaError(property: ValidatedProperty, pData: PropertyShareData, what: string): string | null {
    const label = property.taxdecnumber || property.lotNumber || "a property";
    const supplied = Number(pData?.suppliedArea) || 0;
    const area = Number(property.area) || 0;
    if (supplied <= 0) return `Enter the ${what} area for ${label}.`;
    if (area <= 0) return `${label} has no recorded area, so the ${what} share cannot be computed.`;
    if (supplied > area) return `The ${what} area for ${label} (${supplied} sq.m.) is more than its area (${area} sq.m.).`;
    return null;
}

/**
 * A portion that becomes its own lot needs its own lot number, different from the mother lot's;
 * otherwise two records would carry the same lot number. (Transferring the whole remaining area
 * keeps one record, so a new lot number is optional there.)
 */
export function newLotError(property: ValidatedProperty, pData: PropertyShareData): string | null {
    const supplied = Number(pData?.suppliedArea) || 0;
    const area = Number(property.area) || 0;
    if (!(supplied > 0 && supplied < area)) return null;
    const label = property.taxdecnumber || property.lotNumber || "a property";
    const newLot = String(pData?.newLotNumber ?? "").trim();
    const motherLot = String(property.lotNumber ?? "").trim();
    if (!newLot) return `Enter the new lot number for the ${supplied} sq.m. portion of ${label}.`;
    if (motherLot && newLot.toUpperCase() === motherLot.toUpperCase()) {
        return `The new lot number for the portion of ${label} must differ from the original lot (${motherLot}).`;
    }
    return null;
}

/**
 * Checks the per-property input that decides the taxed value, for the types whose value
 * depends on it. Shared by the transaction screen and the server. Returns an error message or null.
 */
export function propertyInputError(transactionType: string, property: ValidatedProperty, pData: PropertyShareData): string | null {
    const label = property.taxdecnumber || property.lotNumber || "a property";
    if (transactionType === "Exchange") return requiredAreaError(property, pData, "exchanged") ?? newLotError(property, pData);
    if (transactionType === "Partition") return requiredAreaError(property, pData, "partitioned") ?? newLotError(property, pData);
    if (transactionType === "Adjudication") {
        if (!pData?.adjudicationType) return `Select the adjudication scope (Whole or Portion) for ${label}.`;
        if (pData.adjudicationType === "Portion") {
            if (pData.portionType === "Percent") {
                const pct = Number(pData.percentShare) || 0;
                if (pct <= 0) return `Enter the percent share adjudicated for ${label}.`;
                if (pct > 100) return `The percent share for ${label} cannot be more than 100%.`;
            } else if (pData.portionType === "Area") {
                return requiredAreaError(property, pData, "adjudicated") ?? newLotError(property, pData);
            } else {
                return `Select how the portion of ${label} is computed (Percent Share or Area).`;
            }
        }
    }
    if (transactionType === "Sale") {
        if (!pData?.saleScope) return `Select a sale scope (Whole, Portion or Share) for ${label}.`;
        if (pData.saleScope === "Portion") return requiredAreaError(property, pData, "sold") ?? newLotError(property, pData);
        if (pData.saleScope === "Share") {
            if (!pData.selectedOwners?.length) return `Select the co-owner(s) selling their share of ${label}.`;
            const share = parseShare(pData.shareFraction);
            if (share <= 0) return `Enter the share sold for ${label}, e.g. 1/3, 50% or 0.5.`;
            if (share > 1) return `The share sold for ${label} cannot be more than the whole property.`;
        }
    }
    return null;
}

// ---------------------------------------------------------------------------
// Allocation
// ---------------------------------------------------------------------------

/**
 * Split `total` across rows in proportion to `weights`, rounded to centavos,
 * so the parts add up exactly to the rounded total. Equal split when every weight is 0.
 */
export function allocate(total: number, weights: number[]): number[] {
    const n = weights.length;
    if (n === 0) return [];
    const cents = Math.round(roundMoney(total) * 100);
    const clean = weights.map((w) => (Number(w) > 0 ? Number(w) : 0));
    const sum = clean.reduce((a, b) => a + b, 0);
    const shares = sum > 0 ? clean.map((w) => w / sum) : clean.map(() => 1 / n);

    const raw = shares.map((s) => cents * s);
    const parts = raw.map((r) => Math.floor(r));
    let remainder = cents - parts.reduce((a, b) => a + b, 0);
    // Largest remainder first, so rounding lands on the rows that deserve it.
    const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
    for (let k = 0; remainder > 0; k = (k + 1) % n, remainder--) {
        parts[order[k].i] += 1;
    }
    return parts.map((c) => c / 100);
}

// ---------------------------------------------------------------------------
// Group computation
// ---------------------------------------------------------------------------

export interface GroupRowInput {
    marketValue: number;
    /** This row's part of the group's consideration (rows add up to the group total). */
    consideration: number;
}

export interface ComputeOptions {
    notarialDate: string | Date;
    /** Date the penalties are computed as of (defaults to today). */
    asOf?: Date;
    holidays?: HolidayRule[];
    /** A voided transaction owes nothing. */
    voided?: boolean;
}

export interface RowResult {
    marketValue: number;
    consideration: number;
    taxBase: number;
    basicTaxDue: number;
    surcharge: number;
    interest: number;
    totalDue: number;
}

export interface GroupResult {
    totalMarketValue: number;
    consideration: number;
    taxBase: number;
    basicTaxDue: number;
    minimumApplied: boolean;
    surcharge: number;
    interest: number;
    totalAmountDue: number;
    daysElapsed: number;
    validityDate: string;
    validityDateValue: Date | null;
    rows: RowResult[];
}

export function computeGroup(rows: GroupRowInput[], options: ComputeOptions): GroupResult {
    const marketValues = rows.map((r) => Number(r.marketValue) || 0);
    const considerations = rows.map((r) => Number(r.consideration) || 0);

    const totalMarketValue = roundMoney(marketValues.reduce((a, b) => a + b, 0));
    const consideration = roundMoney(considerations.reduce((a, b) => a + b, 0));
    const taxBase = Math.max(totalMarketValue, consideration);

    const rawTax = roundMoney(taxBase * TRANSFER_TAX_RATE);
    const minimumApplied = !options.voided && rawTax < MIN_TRANSFER_TAX;
    const basicTaxDue = options.voided ? 0 : Math.max(rawTax, MIN_TRANSFER_TAX);

    const penalties = calculateTaxPenalties(basicTaxDue, options.notarialDate, options.asOf, options.holidays);
    const surcharge = options.voided ? 0 : penalties.surcharge;
    const interest = options.voided ? 0 : penalties.interest;
    const totalAmountDue = roundMoney(basicTaxDue + surcharge + interest);

    // Weight by market value; fall back to consideration, then to equal parts.
    const weights = totalMarketValue > 0 ? marketValues : consideration > 0 ? considerations : rows.map(() => 1);
    const rowTaxBase = allocate(taxBase, weights);
    const rowBasic = allocate(basicTaxDue, weights);
    const rowSurcharge = allocate(surcharge, weights);
    const rowInterest = allocate(interest, weights);

    return {
        totalMarketValue,
        consideration,
        taxBase,
        basicTaxDue,
        minimumApplied,
        surcharge,
        interest,
        totalAmountDue,
        daysElapsed: penalties.daysElapsed,
        validityDate: penalties.validityDate,
        validityDateValue: penalties.validityDateValue,
        rows: rows.map((_, i) => ({
            marketValue: marketValues[i],
            consideration: considerations[i],
            taxBase: rowTaxBase[i],
            basicTaxDue: rowBasic[i],
            surcharge: rowSurcharge[i],
            interest: rowInterest[i],
            totalDue: roundMoney(rowBasic[i] + rowSurcharge[i] + rowInterest[i]),
        })),
    };
}

// ---------------------------------------------------------------------------
// Whole transaction (header) computation from stored detail rows
// ---------------------------------------------------------------------------

/** The stored detail fields the computation needs (Prisma Decimals are fine). */
export interface DetailLike {
    nt_transactiontype?: string | null;
    nt_transferror?: string | null;
    nt_transferee?: string | null;
    nt_marketvalue?: unknown;
    nt_considerationvalue?: unknown;
}

const norm = (s: string | null | undefined) => (s || "").trim().toUpperCase();

/** One key for "same transaction group", used everywhere. */
export function groupKey(dt: DetailLike): string {
    return `${norm(dt.nt_transactiontype)}|${norm(dt.nt_transferror)}|${norm(dt.nt_transferee)}`;
}

/** Group detail rows, keeping first-seen order of groups and rows. */
export function groupDetails<T extends DetailLike>(details: T[]): T[][] {
    const map = new Map<string, T[]>();
    for (const dt of details) {
        const key = groupKey(dt);
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(dt);
    }
    return [...map.values()];
}

export interface TransactionResult<T> {
    groups: { details: T[]; result: GroupResult }[];
    totalMarketValue: number;
    totalConsideration: number;
    taxBase: number;
    basicTaxDue: number;
    surcharge: number;
    interest: number;
    totalAmountDue: number;
    daysElapsed: number;
    validityDate: string;
    validityDateValue: Date | null;
}

export function computeTransaction<T extends DetailLike>(details: T[], options: ComputeOptions): TransactionResult<T> {
    const groups = groupDetails(details).map((g) => ({
        details: g,
        result: computeGroup(
            g.map((dt) => ({ marketValue: Number(dt.nt_marketvalue) || 0, consideration: Number(dt.nt_considerationvalue) || 0 })),
            options
        ),
    }));
    const sum = (pick: (r: GroupResult) => number) => roundMoney(groups.reduce((acc, g) => acc + pick(g.result), 0));

    // Every group shares the notarial date and as-of date, so days and validity are the same for all.
    const reference = groups[0]?.result ?? computeGroup([], options);
    return {
        groups,
        totalMarketValue: sum((r) => r.totalMarketValue),
        totalConsideration: sum((r) => r.consideration),
        taxBase: sum((r) => r.taxBase),
        basicTaxDue: sum((r) => r.basicTaxDue),
        surcharge: sum((r) => r.surcharge),
        interest: sum((r) => r.interest),
        totalAmountDue: sum((r) => r.totalAmountDue),
        daysElapsed: reference.daysElapsed,
        validityDate: reference.validityDate,
        validityDateValue: reference.validityDateValue,
    };
}

/** Value to store in t_validity (far future means "maximum interest reached", as before). */
export function validityForStorage(validityDateValue: Date | null): Date {
    return validityDateValue ?? new Date("2099-12-31");
}
