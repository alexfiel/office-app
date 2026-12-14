// lib/payments/etracs-sync.ts
//
// Server-only. Brings our transfer tax bills in line with ETRACS, as reported by the ETRACS Gateway
// (vehicleApp's design). News arrives three ways:
//   - webhooks (POST /api/webhooks/etracs), the normal path;
//   - the gateway's event feed (catchUpGatewayEvents), for anything a webhook missed;
//   - a staff check (syncTransferTaxBill), from "Check ETRACS".
// All three go through applyGatewayOrder, which only acts on real changes, so receiving the same
// news twice is harmless.

import { prisma } from "@/lib/prisma";
import { gateway, GatewayError, type GatewayOrder } from "@/lib/etracs/gateway";
import { billOutdated, decideOrderUpdate, orderIdFromRef, WITHDRAW_REASON } from "@/lib/transfer-tax-billing";
import { issueBill, logPaymentEvent, receiptOf, ReceiptConflictError, settleBill, withdrawBills } from "./transfer-tax-bills";

export type SyncResult = "PAID" | "CANCELLED" | "VOIDED" | "PENDING" | "UNCHANGED" | "IGNORED" | "CONFLICT";
type Via = "webhook" | "catch-up" | "staff";

export async function applyGatewayOrder(o: GatewayOrder, { actorId = null, via }: { actorId?: string | null; via: Via }): Promise<SyncResult> {
    // Our bill id is the order's refNo.
    const bill = await prisma.transferTaxBill.findUnique({ where: { id: o.refNo } });
    const action = decideOrderUpdate(bill && bill.provider === "etracs" ? bill : null, o);
    if (action === "ignore") return "IGNORED";
    const b = bill!;
    const log = (name: string, data: Record<string, unknown>) =>
        logPaymentEvent(prisma, { transferTaxId: b.transferTaxId, billId: b.id, action: name, actorId, data: { ...data, via } as never });

    if (action === "mismatch") {
        await log("bill.order_mismatch", { ours: b.externalRef, gateway: o.id });
        return "IGNORED";
    }
    // The order reached ETRACS but we never stored its reference (e.g. a timeout in between).
    if (!b.externalRef) await prisma.transferTaxBill.update({ where: { id: b.id }, data: { externalRef: o.barcode ?? o.id } });

    switch (action) {
        case "pending":
            return "PENDING";
        case "withdraw-stray":
            // Closed here but still open in ETRACS: cancel it there so it cannot be collected.
            try {
                await gateway.cancelOrder(o.id, WITHDRAW_REASON);
                await log("bill.stray_order_cancelled", { orderId: o.id });
            } catch (e) {
                await log("bill.stray_order_cancel_failed", { orderId: o.id, error: e instanceof Error ? e.message : String(e) });
            }
            return "UNCHANGED";
        case "settle":
            try {
                return (await settleBill(b.id, receiptOf(o), actorId)) ? "PAID" : "UNCHANGED";
            } catch (e) {
                if (e instanceof ReceiptConflictError) return "CONFLICT";
                throw e;
            }
        case "paid-after-cancel":
            // Collected after we cancelled it here (the gateway cancel must have failed): staff review.
            await log("bill.paid_after_cancel", { status: b.status, orNumber: o.receipt?.number, amount: Number(o.amount) });
            return "UNCHANGED";
        case "void":
            return voidReceipt(b.id, o, actorId, via);
        case "cancel": {
            const r = await prisma.transferTaxBill.updateMany({
                where: { id: b.id, status: "PENDING" },
                data: { status: "CANCELLED", cancelReason: "ETRACS_CANCELLED", cancelNote: o.cancelReason, cancelledAt: o.cancelledAt ? new Date(o.cancelledAt) : new Date() },
            });
            if (!r.count) return "UNCHANGED";
            await log("bill.cancelled_in_etracs", { note: o.cancelReason });
            return "CANCELLED";
        }
        default:
            return "UNCHANGED";
    }
}

/**
 * The cashier voided the receipt in ETRACS: the payment no longer stands. The bill is closed, the
 * receipt removed from capturedPayment (the bill and the log keep it), and the transaction is
 * approved and unpaid again, so the office can issue a new order.
 */
async function voidReceipt(billId: string, o: GatewayOrder, actorId: string | null, via: Via): Promise<SyncResult> {
    return prisma.$transaction(async (db) => {
        const b = await db.transferTaxBill.findUniqueOrThrow({ where: { id: billId } });
        const r = await db.transferTaxBill.updateMany({
            where: { id: billId, status: { in: ["PAID", "PENDING"] } },
            data: { status: "CANCELLED", cancelReason: "RECEIPT_VOIDED", cancelNote: o.cancelReason, cancelledAt: new Date(o.voidedAt ?? Date.now()) },
        });
        if (!r.count) return "UNCHANGED" as const;
        const orNumber = b.orNumber ?? o.receipt?.number ?? null;
        if (orNumber) await db.capturedPayment.deleteMany({ where: { cp_NewTransferTaxId: b.transferTaxId, cp_receiptnumber: orNumber } });
        await db.newTransferTax.updateMany({
            where: { id: b.transferTaxId, t_status: "paid" },
            data: { t_status: "approved", t_paymentStatus: "unpaid" },
        });
        await logPaymentEvent(db, { transferTaxId: b.transferTaxId, billId, action: "bill.receipt_voided", actorId, data: { orNumber, note: o.cancelReason, via } });
        return "VOIDED" as const;
    });
}

const ORDER_EVENTS = new Set(["payment_order.paid", "payment_order.cancelled", "payment_order.voided"]);

/** Handles one gateway event (webhook body or feed entry). Unknown types are ignored. */
export async function applyGatewayEvent(e: { type: string; data: unknown }, via: Via): Promise<SyncResult> {
    if (!ORDER_EVENTS.has(e.type)) return "IGNORED";
    return applyGatewayOrder(e.data as GatewayOrder, { via });
}

/** Staff: ask ETRACS about a transaction's latest order now. */
export async function syncTransferTaxBill(transferTaxId: string, actorId: string | null) {
    const bill = await prisma.transferTaxBill.findFirst({
        where: { transferTaxId, provider: "etracs", externalRef: { not: null } },
        orderBy: { createdAt: "desc" },
    });
    if (!bill?.externalRef) return { result: "UNCHANGED" as const, message: "This transaction has no ETRACS order of payment." };
    try {
        const o = await gateway.getOrder(orderIdFromRef(bill.externalRef), { fresh: true });
        return { result: await applyGatewayOrder(o, { actorId, via: "staff" }), stale: o.stale };
    } catch (e) {
        return { result: "ERROR" as const, message: e instanceof GatewayError ? `ETRACS: ${e.message}` : e instanceof Error ? e.message : String(e) };
    }
}

const CURSOR_ID = "gateway-events";

/**
 * Reads the gateway's event feed from where we left off. The cursor only moves past events that were
 * applied, so a failure is retried on the next run. A safety net for missed webhooks.
 */
export async function catchUpGatewayEvents({ maxPages = 20 } = {}) {
    const row = await prisma.gatewaySyncState.findUnique({ where: { id: CURSOR_ID } });
    let cursor = row?.cursor ?? "0";
    const counts: Record<string, number> = {};
    for (let page = 0; page < maxPages; page++) {
        const r = await gateway.events(cursor);
        for (const e of r.data) {
            const result = await applyGatewayEvent(e, "catch-up");
            counts[result] = (counts[result] ?? 0) + 1;
            cursor = e.cursor ?? cursor;
            await prisma.gatewaySyncState.upsert({ where: { id: CURSOR_ID }, create: { id: CURSOR_ID, cursor }, update: { cursor } });
        }
        if (!r.hasMore) break;
    }
    return { cursor, counts };
}

/**
 * Orders past their good-until day: the amount due has grown (interest, or the surcharge after day 60),
 * but ETRACS does not stop the cashier from collecting the old order. Withdraws each and issues a new
 * one at today's amount. One failure does not stop the rest.
 */
export async function reissueOutdatedBills(now = new Date()) {
    const pending = await prisma.transferTaxBill.findMany({
        where: { provider: "etracs", status: "PENDING" },
        select: { id: true, transferTaxId: true, goodUntil: true },
        orderBy: { createdAt: "asc" },
    });
    let reissued = 0;
    const failed: { transferTaxId: string; error: string }[] = [];
    for (const b of pending) {
        if (!billOutdated(b.goodUntil, now)) continue;
        try {
            await withdrawBills(b.transferTaxId, null, { reason: "REISSUED", note: "Validity date passed; reissued at the new amount" });
            await issueBill(b.transferTaxId, null);
            reissued++;
        } catch (e) {
            failed.push({ transferTaxId: b.transferTaxId, error: e instanceof Error ? e.message : String(e) });
        }
    }
    return { checked: pending.length, reissued, failed };
}
