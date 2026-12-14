// lib/transfer-tax-billing.ts
//
// Pure rules for transfer tax orders of payment through ETRACS (no database, no network), so they
// can be tested on their own. The server side is lib/payments/transfer-tax-bills.ts and
// lib/payments/etracs-sync.ts; the gateway client is lib/etracs/gateway.ts.

import { roundMoney } from "@/lib/tax-utils";
import { toDateKey } from "@/lib/working-days";

/** Payment modes written to capturedPayment.cp_modeOfPayment. */
export const MODE_ONLINE = "Online"; // recorded from ETRACS (the cashier posted the receipt there)
export const MODE_CAPTURED = "Captured Payment"; // entered by staff in this app

/** Reason sent with our own cancellations; their cancelled events are already handled locally. */
export const WITHDRAW_REASON = "Withdrawn by the transfer tax system";

/** Each amount on a bill goes to its own ETRACS item account (Settings → ETRACS accounts). */
export const ETRACS_ACCOUNT_KEYS = ["TRANSFER_TAX", "SURCHARGE", "INTEREST"] as const;
export type EtracsAccountKey = (typeof ETRACS_ACCOUNT_KEYS)[number];
export const ETRACS_ACCOUNT_LABEL: Record<EtracsAccountKey, string> = {
    TRANSFER_TAX: "Transfer tax",
    SURCHARGE: "Surcharge (25%)",
    INTEREST: "Interest (2% a month)",
};
/** Environment fallback for each account, used when none is set in Settings. */
export const ETRACS_ACCOUNT_ENV: Record<EtracsAccountKey, string> = {
    TRANSFER_TAX: "ETRACS_ITEM_TRANSFER_TAX",
    SURCHARGE: "ETRACS_ITEM_SURCHARGE",
    INTEREST: "ETRACS_ITEM_INTEREST",
};
/** What ETRACS accepts as an item account code. */
export const ITEM_CODE = /^[A-Za-z0-9_.:-]{1,50}$/;

export interface BillLine {
    code: EtracsAccountKey;
    name: string;
    amount: number;
    etracsItemCode: string | null;
}

/**
 * The lines of a bill from a transaction's totals: tax due, surcharge and interest, each to its own
 * ETRACS account; zero amounts are left out. The tax line is the total less the penalties, so the
 * lines always add up to the total exactly.
 */
export function billLines(
    totals: { total: number; surcharge: number; interest: number },
    codes: Partial<Record<EtracsAccountKey, string | null>>
): BillLine[] {
    const surcharge = roundMoney(totals.surcharge);
    const interest = roundMoney(totals.interest);
    const tax = roundMoney(totals.total - surcharge - interest);
    const line = (code: EtracsAccountKey, amount: number): BillLine => ({
        code,
        name: ETRACS_ACCOUNT_LABEL[code],
        amount,
        etracsItemCode: codes[code]?.trim() || null,
    });
    return [line("TRANSFER_TAX", tax), line("SURCHARGE", surcharge), line("INTEREST", interest)].filter((l) => l.amount > 0);
}

/** Lines that cannot go to ETRACS because their account is not set. */
export function missingAccounts(lines: BillLine[]): string[] {
    return lines.filter((l) => !l.etracsItemCode).map((l) => l.name);
}

/** The amount of an order: the transaction's total to the centavo (older records keep many decimals). */
export function orderAmount(totalAmountDue: number | string | { toString(): string }): number {
    return roundMoney(Number(totalAmountDue));
}

/** Payee of a manager's check for transfer tax. */
export const MANAGERS_CHECK_PAYEE = "CITY TREASURER'S OFFICE - TAGBILARAN";

/** Lines printed on the computation sheet of an unpaid transaction: how to pay by manager's check. */
export function managersCheckInstructions(amount: string): string[] {
    return [
        "PAYMENT BY MANAGER'S CHECK",
        `Payee: ${MANAGERS_CHECK_PAYEE}`,
        `Amount: Php ${amount} (the Grand Total Tax Due)`,
        "Present the check at the City Treasurer's Office with this computation sheet.",
    ];
}

/** Other ETRACS settings kept in Settings (EtracsConfig), each with its environment fallback. */
export const ETRACS_CONFIG_KEYS = ["PAYMENT_ORDER_TYPE", "CONNECTION"] as const;
export type EtracsConfigKey = (typeof ETRACS_CONFIG_KEYS)[number];
export const ETRACS_CONFIG_ENV: Record<EtracsConfigKey, string> = {
    PAYMENT_ORDER_TYPE: "ETRACS_PAYMENTORDER_TYPE",
    CONNECTION: "ETRACS_PAYMENTORDER_CONNECTION",
};
/** What the gateway accepts: a payment order type id up to 100 characters, a connection up to 50. */
const CONFIG_VALUE: Record<EtracsConfigKey, RegExp> = {
    PAYMENT_ORDER_TYPE: /^[A-Za-z0-9_.:-]{1,100}$/,
    CONNECTION: /^[A-Za-z0-9_.:-]{1,50}$/,
};
export function validConfigValue(key: EtracsConfigKey, value: string): boolean {
    return CONFIG_VALUE[key].test(value);
}

/**
 * Whether orders of payment can be issued: the gateway, the payment order type and the three item
 * accounts must be set. The barcode connection may stay empty (the gateway's first allowed one).
 */
export function etracsReadiness(m: {
    gateway: boolean;
    orderType: string | null;
    /** false when the gateway's list of this app's types lacks it; null/undefined when not known. */
    orderTypeAllowed?: boolean | null;
    accounts: Partial<Record<EtracsAccountKey, string | null>>;
}): { ready: boolean; missing: string[] } {
    const missing: string[] = [];
    if (!m.gateway) missing.push("Gateway connection");
    if (!m.orderType?.trim()) missing.push("Payment order type");
    else if (m.orderTypeAllowed === false) missing.push("Payment order type not allowed for this app");
    for (const k of ETRACS_ACCOUNT_KEYS) if (!m.accounts[k]?.trim()) missing.push(ETRACS_ACCOUNT_LABEL[k]);
    return { ready: missing.length === 0, missing };
}

/** Past its good-until day the amount has grown (more interest, or the surcharge), so the order is reissued. */
export function billOutdated(goodUntil: Date, now: Date): boolean {
    return toDateKey(now) > toDateKey(goodUntil);
}

/**
 * What was still due when ETRACS collected an order for less than the amount due on the payment
 * day. The receipt stands (it is legally issued); the office collects the difference.
 */
export function shortfallOf(paid: number, dueOnPaymentDay: number): number {
    return Math.max(0, roundMoney(dueOnPaymentDay - paid));
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The payer on the order: the transaction's transferees, each once, as written. */
export function payerName(transferees: (string | null | undefined)[]): string {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const raw of transferees) {
        const name = (raw ?? "").trim().replace(/\s+/g, " ");
        if (!name || seen.has(name.toUpperCase())) continue;
        seen.add(name.toUpperCase());
        names.push(name);
    }
    return clip(names.join("; ") || "-", 200);
}

export { clip };

/** The gateway order id from our stored reference (the barcode `prefix:objid`, or the bare objid). */
export function orderIdFromRef(ref: string) {
    return ref.slice(ref.lastIndexOf(":") + 1);
}

/** The parts of a gateway order the decision needs. */
export interface OrderState {
    id: string;
    status: "OPEN" | "PAID" | "CANCELLED";
    voidedAt: string | null;
    cancelReason: string | null;
}
export interface BillState {
    status: string; // PENDING | PAID | CANCELLED
    externalRef: string | null;
}

export type OrderAction =
    | "ignore" // not ours
    | "mismatch" // a different order than the one we stored: staff review
    | "pending" // still open, nothing to do
    | "withdraw-stray" // open in ETRACS but cancelled here: cancel it there too
    | "settle" // paid: record the receipt
    | "paid-after-cancel" // collected after we cancelled it here: staff review
    | "void" // the receipt was voided: the transaction is unpaid again
    | "cancel" // cancelled in ETRACS before payment
    | "unchanged";

/** How a gateway order changes our bill. Every way news arrives (webhook, feed, staff check) goes through this. */
export function decideOrderUpdate(bill: BillState | null, o: OrderState): OrderAction {
    if (!bill) return "ignore";
    if (bill.externalRef && orderIdFromRef(bill.externalRef) !== o.id) return "mismatch";
    if (o.status === "OPEN") return bill.status === "PENDING" ? "pending" : "withdraw-stray";
    if (o.status === "PAID") {
        if (bill.status === "PAID") return "unchanged";
        return bill.status === "PENDING" ? "settle" : "paid-after-cancel";
    }
    // CANCELLED
    if (o.voidedAt) return bill.status === "PAID" || bill.status === "PENDING" ? "void" : "unchanged";
    if (o.cancelReason === WITHDRAW_REASON) return "unchanged"; // our own cancellation, recorded by its caller
    return bill.status === "PENDING" ? "cancel" : "unchanged";
}

/**
 * The schedule for the catch-up sync (POST /api/payments/etracs/sync), started from
 * instrumentation.ts. On when PAYMENT_PROVIDER=etracs and ETRACS_SYNC_TOKEN is set;
 * ETRACS_SYNC_EVERY_MINUTES changes the interval (default 5; 0 = off).
 */
export function etracsSyncSchedule(env: Record<string, string | undefined>) {
    if (env.PAYMENT_PROVIDER !== "etracs" || !env.ETRACS_SYNC_TOKEN) return null;
    const set = Number(env.ETRACS_SYNC_EVERY_MINUTES);
    const minutes = env.ETRACS_SYNC_EVERY_MINUTES && Number.isFinite(set) && set >= 0 ? set : 5;
    if (minutes === 0) return null;
    return {
        everyMs: minutes * 60_000,
        url: `http://127.0.0.1:${env.PORT || "3000"}/api/payments/etracs/sync`,
        token: env.ETRACS_SYNC_TOKEN,
    };
}

export interface BillSummary {
    status: string;
    externalRef: string | null;
    orNumber: string | null;
    shortfall: number | string | null;
    cancelReason: string | null;
}
export type PaymentNote = { label: string; tone: "info" | "ok" | "warn"; detail?: string };

/** The ETRACS line under a transaction's status in the list (null: nothing to add). */
export function paymentNote(latest: BillSummary | null | undefined, txStatus: string, provider: "etracs" | "manual"): PaymentNote | null {
    const status = (txStatus || "").toLowerCase();
    if (status === "voided") return null;
    if (latest?.status === "PAID") {
        const short = Number(latest.shortfall) || 0;
        return short > 0
            ? { label: `Underpaid ₱${short.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, tone: "warn", detail: `ETRACS OR ${latest.orNumber}: collected after the amount went up` }
            : { label: "Paid via ETRACS", tone: "ok", detail: latest.orNumber ? `OR ${latest.orNumber}` : undefined };
    }
    if (status === "paid") return null;
    if (latest?.status === "CANCELLED" && latest.cancelReason === "RECEIPT_VOIDED") {
        return { label: "Receipt voided", tone: "warn", detail: latest.orNumber ? `ETRACS OR ${latest.orNumber} was voided; issue a new order` : undefined };
    }
    if (status !== "approved") return null;
    if (latest?.status === "PENDING") return { label: "Order of payment issued", tone: "info", detail: latest.externalRef ?? undefined };
    if (provider !== "etracs") return null;
    if (latest?.status === "CANCELLED" && latest.cancelReason === "ETRACS_CANCELLED") {
        return { label: "Cancelled in ETRACS", tone: "warn", detail: "Issue a new order of payment" };
    }
    return { label: "Order not issued", tone: "warn", detail: "Issue the order of payment" };
}
