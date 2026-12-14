"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { gateway, GatewayError } from "@/lib/etracs/gateway";
import { catchUpGatewayEvents, reissueOutdatedBills, syncTransferTaxBill } from "@/lib/payments/etracs-sync";
import { issueBill, paymentProvider } from "@/lib/payments/transfer-tax-bills";
import { ETRACS_ACCOUNT_ENV, ETRACS_ACCOUNT_KEYS, ETRACS_ACCOUNT_LABEL, ITEM_CODE, type EtracsAccountKey } from "@/lib/transfer-tax-billing";

async function currentUser() {
    const session = await auth();
    if (!session?.user?.id) return null;
    return prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, name: true, role: true } });
}

const message = (e: unknown) => (e instanceof GatewayError ? `ETRACS: ${e.message}` : e instanceof Error ? e.message : String(e));

/** "etracs" or "manual": decides which payment actions the screens offer. */
export async function getPaymentProvider() {
    return paymentProvider();
}

export interface EtracsAccountRow {
    key: EtracsAccountKey;
    label: string;
    itemCode: string | null;
    title: string | null;
    /** Where the code comes from: Settings, the environment fallback, or nowhere yet. */
    source: "settings" | "env" | "none";
}

export interface EtracsSettings {
    provider: "etracs" | "manual";
    configured: { gateway: boolean; webhookSecret: boolean; orderType: boolean; syncToken: boolean };
    accounts: EtracsAccountRow[];
    lastSync: { cursor: string; at: string } | null;
    events: { id: string; action: string; createdAt: string; controlNumber: string | null; data: unknown }[];
}

/** Settings → ETRACS (administrators). */
export async function getEtracsSettings(): Promise<{ error?: string; settings?: EtracsSettings }> {
    const user = await currentUser();
    if (user?.role !== "ADMIN") return { error: "Only administrators can see the ETRACS settings." };

    const [rows, sync, events] = await Promise.all([
        prisma.etracsAccount.findMany(),
        prisma.gatewaySyncState.findUnique({ where: { id: "gateway-events" } }),
        prisma.paymentEventLog.findMany({ orderBy: { createdAt: "desc" }, take: 25 }),
    ]);
    const taxIds = [...new Set(events.map((e) => e.transferTaxId).filter((id): id is string => !!id))];
    const taxes = await prisma.newTransferTax.findMany({ where: { id: { in: taxIds } }, select: { id: true, t_controlNumber: true } });
    const control = new Map(taxes.map((t) => [t.id, t.t_controlNumber]));

    const env = (name: string) => !!process.env[name]?.trim();
    return {
        settings: {
            provider: paymentProvider(),
            configured: {
                gateway: env("GATEWAY_URL") && env("GATEWAY_CLIENT_ID") && env("GATEWAY_CLIENT_SECRET"),
                webhookSecret: env("GATEWAY_WEBHOOK_SECRET"),
                orderType: env("ETRACS_PAYMENTORDER_TYPE"),
                syncToken: env("ETRACS_SYNC_TOKEN"),
            },
            accounts: ETRACS_ACCOUNT_KEYS.map((key) => {
                const row = rows.find((r) => r.key === key);
                const fallback = process.env[ETRACS_ACCOUNT_ENV[key]]?.trim() || null;
                return {
                    key,
                    label: ETRACS_ACCOUNT_LABEL[key],
                    itemCode: row?.itemCode || fallback,
                    title: row?.title ?? null,
                    source: row?.itemCode ? "settings" : fallback ? "env" : "none",
                };
            }),
            lastSync: sync ? { cursor: sync.cursor, at: sync.updatedAt.toISOString() } : null,
            events: events.map((e) => ({
                id: e.id,
                action: e.action,
                createdAt: e.createdAt.toISOString(),
                controlNumber: e.transferTaxId ? control.get(e.transferTaxId) ?? null : null,
                data: e.data,
            })),
        },
    };
}

/** Sets the ETRACS item account for one amount; checked against ETRACS when the gateway answers. */
export async function saveEtracsAccount(key: string, itemCode: string) {
    const user = await currentUser();
    if (user?.role !== "ADMIN") return { error: "Only administrators can change the ETRACS accounts." };
    if (!ETRACS_ACCOUNT_KEYS.includes(key as EtracsAccountKey)) return { error: "Unknown account." };
    const code = itemCode.trim();

    if (!code) {
        await prisma.etracsAccount.deleteMany({ where: { key } });
        revalidatePath("/settings");
        return { success: true };
    }
    if (!ITEM_CODE.test(code)) return { error: "Enter an ETRACS item account code (letters, digits, - _ . :)." };

    let title: string | null = null;
    let warning: string | undefined;
    try {
        const found = await gateway.itemAccount(code);
        if (!found) return { error: `ETRACS has no item account ${code}.` };
        title = found.title;
    } catch (e) {
        warning = `Saved without checking: ${message(e)}`;
    }
    await prisma.etracsAccount.upsert({
        where: { key },
        create: { key, itemCode: code, title, updatedById: user.id },
        update: { itemCode: code, title, updatedById: user.id },
    });
    revalidatePath("/settings");
    return { success: true, title, warning };
}

/** Item accounts whose code starts with, or title contains, the text (administrators). */
export async function searchEtracsItemAccounts(q: string) {
    const user = await currentUser();
    if (user?.role !== "ADMIN") return { error: "Only administrators can search ETRACS accounts." };
    if (q.trim().length < 2) return { results: [] };
    try {
        return { results: await gateway.searchItemAccounts(q.trim(), 20) };
    } catch (e) {
        return { error: message(e) };
    }
}

/** Runs the catch-up sync now (administrators). */
export async function runEtracsSyncNow() {
    const user = await currentUser();
    if (user?.role !== "ADMIN") return { error: "Only administrators can run the ETRACS sync." };
    if (paymentProvider() !== "etracs") return { error: "PAYMENT_PROVIDER is not etracs." };
    try {
        const catchUp = await catchUpGatewayEvents();
        const reissued = await reissueOutdatedBills();
        revalidatePath("/viewTransferTaxList");
        return { success: true, counts: catchUp.counts, reissued: reissued.reissued, failed: reissued.failed };
    } catch (e) {
        return { error: message(e) };
    }
}

/** "Check ETRACS": asks ETRACS about the transaction's order of payment now. */
export async function checkEtracsPayment(transferTaxId: string) {
    const user = await currentUser();
    if (!user) return { error: "Unauthorized. Please log in." };
    const r = await syncTransferTaxBill(transferTaxId, user.id);
    revalidatePath("/viewTransferTaxList");
    if (r.result === "ERROR") return { error: r.message };
    const text: Record<string, string> = {
        PAID: "Paid at ETRACS: the receipt has been recorded.",
        PENDING: "Not paid yet: the order of payment is still open in ETRACS.",
        CANCELLED: "The order of payment was cancelled in ETRACS. Issue a new one if the tax is still to be paid.",
        VOIDED: "The ETRACS receipt was voided: the transaction is unpaid again.",
        CONFLICT: "Paid at ETRACS, but the receipt number is already recorded on another transaction. Check the captured payments.",
        UNCHANGED: "No change.",
        IGNORED: "No change.",
    };
    return { success: true, result: r.result, message: (r.message ?? text[r.result]) + ("stale" in r && r.stale ? " (ETRACS could not be reached; last known state.)" : "") };
}

/** Issues (or reissues) the ETRACS order of payment of an approved transaction. */
export async function issueOrderOfPayment(transferTaxId: string) {
    const user = await currentUser();
    if (!user) return { error: "Unauthorized. Please log in." };
    const tax = await prisma.newTransferTax.findUnique({ where: { id: transferTaxId }, select: { t_userId: true, t_NotarialId: true } });
    if (!tax) return { error: "Transaction not found." };
    if (user.role !== "ADMIN" && user.role !== "APPROVER" && tax.t_userId !== user.id) {
        return { error: "Only the person who created this computation, an approver or an administrator can issue its order of payment." };
    }
    try {
        const r = await issueBill(transferTaxId, user.id);
        revalidatePath("/viewTransferTaxList");
        revalidatePath(`/newTransferTax/summary/${tax.t_NotarialId}`);
        if (!r.issued) return { error: "Payments are captured manually (PAYMENT_PROVIDER is not etracs)." };
        return { success: true, message: r.reused ? `The order of payment is still valid (${r.barcode}).` : `Order of payment issued (${r.barcode}).` };
    } catch (e) {
        return { error: message(e) };
    }
}
