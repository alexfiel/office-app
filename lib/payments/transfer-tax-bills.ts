// lib/payments/transfer-tax-bills.ts
//
// Server-only. Orders of payment for transfer taxes through the ETRACS Gateway (as vehicleApp does):
//
//   issueBill      approved transaction → ETRACS payment order (barcode for the cashier)
//   withdrawBills  before anything changes the amount or status: cancels the open order first, so
//                  nothing stale can be collected; if the cashier already collected it, records the
//                  receipt and throws AlreadyPaidError so the caller stops
//   settleBill     the one place an ETRACS receipt is recorded (webhook, feed, staff check, withdraw)
//
// PAYMENT_PROVIDER=manual (the default) issues nothing: staff capture the OR as before, and every
// function here is a no-op for transactions without ETRACS bills.

import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { gateway, GatewayError, type GatewayOrder } from "@/lib/etracs/gateway";
import { loadHolidayRules, rebuildTransferTaxTotals } from "@/lib/transfer-tax-service";
import { computeTransaction } from "@/lib/transfer-tax-compute";
import {
    billLines,
    billOutdated,
    clip,
    ETRACS_ACCOUNT_ENV,
    ETRACS_ACCOUNT_KEYS,
    ETRACS_CONFIG_ENV,
    missingAccounts,
    orderAmount,
    MODE_ONLINE,
    orderIdFromRef,
    payerName,
    shortfallOf,
    WITHDRAW_REASON,
    type EtracsAccountKey,
} from "@/lib/transfer-tax-billing";

type Db = typeof prisma | Prisma.TransactionClient;

export function paymentProvider(): "etracs" | "manual" {
    return process.env.PAYMENT_PROVIDER === "etracs" ? "etracs" : "manual";
}

export async function logPaymentEvent(
    db: Db,
    e: { transferTaxId?: string | null; billId?: string | null; action: string; actorId?: string | null; data?: Prisma.InputJsonValue }
) {
    await db.paymentEventLog.create({
        data: { transferTaxId: e.transferTaxId ?? null, billId: e.billId ?? null, action: e.action, actorId: e.actorId ?? null, data: e.data },
    });
}

/** The ETRACS item account for each amount: Settings first, then the environment fallback. */
export async function etracsAccountCodes(): Promise<Record<EtracsAccountKey, string | null>> {
    const rows = await prisma.etracsAccount.findMany();
    const byKey = new Map(rows.map((r) => [r.key, r.itemCode]));
    return Object.fromEntries(
        ETRACS_ACCOUNT_KEYS.map((k) => [k, byKey.get(k)?.trim() || process.env[ETRACS_ACCOUNT_ENV[k]]?.trim() || null])
    ) as Record<EtracsAccountKey, string | null>;
}

export type ConfigSource = "settings" | "env" | "none";
export interface EtracsConfigValues {
    orderType: string | null;
    orderTypeTitle: string | null;
    connection: string | null;
    source: { orderType: ConfigSource; connection: ConfigSource };
}

/** Payment order type and barcode connection: Settings first, then the environment fallback. */
export async function etracsConfig(): Promise<EtracsConfigValues> {
    const rows = await prisma.etracsConfig.findMany();
    const pick = (key: keyof typeof ETRACS_CONFIG_ENV) => {
        const row = rows.find((r) => r.key === key);
        const saved = row?.value.trim();
        if (saved) return { value: saved, title: row!.title ?? null, source: "settings" as const };
        const env = process.env[ETRACS_CONFIG_ENV[key]]?.trim();
        return env ? { value: env, title: null, source: "env" as const } : { value: null, title: null, source: "none" as const };
    };
    const type = pick("PAYMENT_ORDER_TYPE");
    const connection = pick("CONNECTION");
    return {
        orderType: type.value,
        orderTypeTitle: type.title,
        connection: connection.value,
        source: { orderType: type.source, connection: connection.source },
    };
}

/** Thrown when an order we meant to cancel was already paid; the receipt has been recorded. */
export class AlreadyPaidError extends Error {
    constructor(readonly receipts: string[]) {
        super(
            `Already paid at the City Treasurer's Office (OR ${receipts.join(", ")}). ` +
                "The payment has been recorded; nothing else was changed."
        );
        this.name = "AlreadyPaidError";
    }
}

const isApproved = (s: string | null) => (s || "").toLowerCase() === "approved";

/** The receipt of a paid gateway order. */
export function receiptOf(o: GatewayOrder) {
    return {
        orNumber: o.receipt?.number ?? "",
        paidAt: new Date(o.receipt?.date ?? o.paidAt ?? Date.now()),
        amount: Number(o.amount),
        source: `ETRACS ${o.receipt?.type ?? "cashreceipt"}`,
    };
}

export type IssueResult = { issued: false; reason: "manual" } | { issued: true; billId: string; barcode: string | null; amount: number; reused: boolean };

/**
 * Issues the ETRACS payment order of an approved transaction (PAYMENT_PROVIDER=etracs).
 * Keeps a pending order that still has the right amount; otherwise withdraws it and issues a new one.
 * Past the validity date the amount is first recomputed as of today. Throws with a message for staff.
 */
export async function issueBill(transferTaxId: string, actorId: string | null): Promise<IssueResult> {
    if (paymentProvider() !== "etracs") return { issued: false, reason: "manual" };
    const now = new Date();

    let tax = await prisma.newTransferTax.findUnique({ where: { id: transferTaxId }, include: { t_transfertaxdetails: true } });
    if (!tax) throw new Error("Transaction not found.");
    if (!isApproved(tax.t_status)) throw new Error(`Only approved transactions get an order of payment (status: ${tax.t_status}).`);

    const pending = await prisma.transferTaxBill.findMany({ where: { transferTaxId, status: "PENDING" } });
    const current = pending.find(
        (b) => Number(b.amount) === orderAmount(tax!.t_TotalAmountDue) && b.goodUntil.getTime() === tax!.t_validity.getTime() && !billOutdated(b.goodUntil, now)
    );
    if (current && pending.length === 1 && current.externalRef) {
        return { issued: true, billId: current.id, barcode: current.externalRef, amount: Number(current.amount), reused: true };
    }
    if (pending.length) await withdrawBills(transferTaxId, actorId, { reason: "REISSUED" });

    // Penalties grew since the computation: recompute as of today (the approved assessment is unchanged).
    if (billOutdated(tax.t_validity, now)) {
        await prisma.$transaction((db) => rebuildTransferTaxTotals(db, transferTaxId, now), { timeout: 60000, maxWait: 10000 });
        await logPaymentEvent(prisma, { transferTaxId, action: "transaction.recomputed_for_order", actorId, data: { asOf: now.toISOString(), before: Number(tax.t_TotalAmountDue) } });
        tax = (await prisma.newTransferTax.findUnique({ where: { id: transferTaxId }, include: { t_transfertaxdetails: true } }))!;
    }

    const config = await etracsConfig();
    const typeId = config.orderType;
    if (!typeId) throw new Error("No ETRACS payment order type set. Set it in Settings → ETRACS payments.");
    const total = orderAmount(tax.t_TotalAmountDue);
    if (!(total > 0)) throw new Error("Nothing to pay on this transaction.");
    const lines = billLines({ total, surcharge: Number(tax.t_TotalSurcharge), interest: Number(tax.t_TotalInterest) }, await etracsAccountCodes());
    const missing = missingAccounts(lines);
    if (missing.length) throw new Error(`No ETRACS account set for: ${missing.join(", ")}. Set it in Settings → ETRACS accounts.`);

    const bill = await prisma.transferTaxBill.create({
        data: {
            transferTaxId,
            amount: total,
            breakdown: lines as unknown as Prisma.InputJsonValue,
            goodUntil: tax.t_validity,
            provider: "etracs",
            createdById: actorId,
        },
    });

    const input = {
        refNo: bill.id,
        typeId,
        connection: config.connection || undefined,
        payer: {
            name: payerName(tax.t_transfertaxdetails.map((d) => d.nt_transferee)),
            address: clip(process.env.LGU_ADDRESS?.trim() || "Tagbilaran City, Bohol", 300),
        },
        particulars: clip(`Transfer tax ${tax.t_controlNumber}`, 500),
        items: lines.map((l) => ({ itemCode: l.etracsItemCode!, amount: l.amount, remarks: clip(`${l.name} - ${tax!.t_controlNumber}`, 200) })),
        expectedTotal: total,
    };

    try {
        // The bill id is both the order's refNo and the idempotency key: a retry never makes a second order.
        const o = await gateway.createOrder(input, `office-transfertax-bill-${bill.id}`);
        const barcode = o.barcode ?? o.id;
        await prisma.transferTaxBill.update({ where: { id: bill.id }, data: { externalRef: barcode } });
        await logPaymentEvent(prisma, { transferTaxId, billId: bill.id, action: "bill.issued", actorId, data: { barcode, amount: total, goodUntil: tax.t_validity.toISOString() } });
        return { issued: true, billId: bill.id, barcode, amount: total, reused: false };
    } catch (e) {
        // The gateway timed out on ETRACS, so the order may exist: look it up before giving up.
        if (e instanceof GatewayError && e.code === "idempotency_outcome_unknown") {
            const open = (await gateway.ordersByRef(bill.id).catch(() => [])).find((o) => o.status === "OPEN");
            if (open) {
                const barcode = open.barcode ?? open.id;
                await prisma.transferTaxBill.update({ where: { id: bill.id }, data: { externalRef: barcode } });
                await logPaymentEvent(prisma, { transferTaxId, billId: bill.id, action: "bill.issued", actorId, data: { barcode, amount: total, recovered: true } });
                return { issued: true, billId: bill.id, barcode, amount: total, reused: false };
            }
        }
        // Not issued: close the bill here. If ETRACS made the order after all, the sync cancels it there.
        await prisma.transferTaxBill.update({
            where: { id: bill.id },
            data: { status: "CANCELLED", cancelReason: "NOT_ISSUED", cancelNote: e instanceof Error ? e.message : String(e), cancelledAt: new Date() },
        });
        await logPaymentEvent(prisma, { transferTaxId, billId: bill.id, action: "bill.issue_failed", actorId, data: { error: e instanceof Error ? e.message : String(e) } });
        if (e instanceof GatewayError && e.code === "idempotency_outcome_unknown") {
            throw new Error("ETRACS did not confirm the order of payment. Check with the Treasurer's Office before trying again.");
        }
        throw new Error(e instanceof GatewayError ? `ETRACS: ${e.message}` : e instanceof Error ? e.message : "Could not issue the order of payment.");
    }
}

/**
 * Cancels the pending ETRACS orders of a transaction. Call it *before* changing the transaction
 * (edit, return for revision, recompute, notarial date correction, void, delete, manual capture).
 * Throws if ETRACS cannot be reached, so the caller does not go on and leave a collectible order;
 * throws AlreadyPaidError (after recording the receipt) if the cashier already collected it.
 */
export async function withdrawBills(transferTaxId: string, actorId: string | null, opts: { reason?: string; note?: string } = {}) {
    const bills = await prisma.transferTaxBill.findMany({ where: { transferTaxId, status: "PENDING", provider: "etracs" } });
    const receipts: string[] = [];
    for (const b of bills) {
        let paid: GatewayOrder | null = null;
        try {
            if (b.externalRef) {
                await gateway.cancelOrder(orderIdFromRef(b.externalRef), WITHDRAW_REASON);
            } else {
                // Never confirmed: cancel any order ETRACS made for it after all.
                for (const o of await gateway.ordersByRef(b.id)) {
                    if (o.status === "OPEN") await gateway.cancelOrder(o.id, WITHDRAW_REASON);
                    if (o.status === "PAID") paid = o;
                }
            }
        } catch (e) {
            if (e instanceof GatewayError && e.code === "already_paid" && e.body.order) paid = e.body.order as GatewayOrder;
            else if (e instanceof GatewayError) throw new Error(`ETRACS: ${e.message} The transaction was not changed.`);
            else throw e;
        }
        if (paid) {
            const r = receiptOf(paid);
            if (!b.externalRef) await prisma.transferTaxBill.update({ where: { id: b.id }, data: { externalRef: paid.barcode ?? paid.id } });
            await settleBill(b.id, r, actorId);
            receipts.push(r.orNumber);
            continue;
        }
        const done = await prisma.transferTaxBill.updateMany({
            where: { id: b.id, status: "PENDING" },
            data: { status: "CANCELLED", cancelReason: opts.reason ?? "WITHDRAWN", cancelNote: opts.note ?? null, cancelledAt: new Date() },
        });
        if (done.count) await logPaymentEvent(prisma, { transferTaxId, billId: b.id, action: "bill.withdrawn", actorId, data: { reason: opts.reason ?? "WITHDRAWN", externalRef: b.externalRef } });
    }
    if (receipts.length) throw new AlreadyPaidError(receipts);
}

/** withdrawBills for server actions: an error message for staff, or null when it is safe to go on. */
export async function withdrawOrMessage(transferTaxId: string, actorId: string | null, opts?: { reason?: string; note?: string }) {
    try {
        await withdrawBills(transferTaxId, actorId, opts);
        return null;
    } catch (e) {
        return e instanceof Error ? e.message : "Could not cancel the ETRACS order of payment.";
    }
}

/**
 * Records an ETRACS receipt: the bill is PAID, the receipt goes to capturedPayment (mode "Online"),
 * and the transaction is paid. An order collected after its amount went up is still settled (the
 * receipt is legally issued); the difference is kept as the bill's shortfall for the office.
 * Returns false if the bill was not pending.
 */
export async function settleBill(
    billId: string,
    r: { orNumber: string; paidAt: Date; amount: number; source: string },
    actorId: string | null
): Promise<boolean> {
    const bill = await prisma.transferTaxBill.findUniqueOrThrow({ where: { id: billId } });
    if (bill.status !== "PENDING") return false;
    const tax = await prisma.newTransferTax.findUniqueOrThrow({
        where: { id: bill.transferTaxId },
        include: { t_transfertaxdetails: true, notarialDocument: true },
    });

    let due = Number(bill.amount);
    if (billOutdated(bill.goodUntil, r.paidAt)) {
        due = computeTransaction(tax.t_transfertaxdetails, {
            notarialDate: tax.notarialDocument.notarialDate,
            asOf: r.paidAt,
            holidays: await loadHolidayRules(),
        }).totalAmountDue;
    }
    const shortfall = shortfallOf(r.amount, Math.max(due, Number(bill.amount)));

    const settle = prisma.$transaction(async (db) => {
        const done = await db.transferTaxBill.updateMany({
            where: { id: billId, status: "PENDING" },
            data: { status: "PAID", orNumber: r.orNumber, paidAt: r.paidAt, paidAmount: r.amount, shortfall: shortfall > 0 ? shortfall : null },
        });
        if (done.count !== 1) return false;
        const payment = {
            cp_receiptnumber: r.orNumber,
            cp_amount: r.amount,
            cp_paymentDate: r.paidAt,
            cp_remarks: clip(`Paid at the City Treasurer's Office through ETRACS (${r.source}), order ${bill.externalRef ?? bill.id}`, 500),
            cp_modeOfPayment: MODE_ONLINE,
            cp_UserId: null,
        };
        await db.capturedPayment.upsert({
            where: { cp_NewTransferTaxId: tax.id },
            create: { ...payment, cp_NewTransferTaxId: tax.id },
            update: payment,
        });
        await db.newTransferTax.update({ where: { id: tax.id }, data: { t_status: "paid", t_paymentStatus: "paid" } });
        await logPaymentEvent(db, { transferTaxId: tax.id, billId, action: "bill.paid", actorId, data: { orNumber: r.orNumber, amount: r.amount, paidAt: r.paidAt.toISOString(), source: r.source } });
        if (shortfall > 0) {
            await logPaymentEvent(db, { transferTaxId: tax.id, billId, action: "bill.shortfall", actorId, data: { paid: r.amount, due, shortfall } });
        }
        return true;
    });
    try {
        return await settle;
    } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
            await logPaymentEvent(prisma, { transferTaxId: tax.id, billId, action: "bill.receipt_conflict", actorId, data: { orNumber: r.orNumber } });
            throw new ReceiptConflictError(r.orNumber);
        }
        throw e;
    }
}

/** The ETRACS receipt number is already recorded on another transaction: staff review. */
export class ReceiptConflictError extends Error {
    constructor(readonly orNumber: string) {
        super(`ETRACS receipt OR ${orNumber} is already recorded on another transaction. Check the captured payments.`);
        this.name = "ReceiptConflictError";
    }
}
