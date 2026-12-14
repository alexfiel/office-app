import { timingSafeEqual } from "node:crypto";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GatewayError } from "@/lib/etracs/gateway";
import { catchUpGatewayEvents, reissueOutdatedBills } from "@/lib/payments/etracs-sync";

/**
 * POST /api/payments/etracs/sync
 *
 * Safety net for missed webhooks: applies the ETRACS Gateway's event feed from where the last run
 * stopped, then reissues pending orders whose validity date has passed (the amount grew). Run by
 * instrumentation.ts every few minutes with `Authorization: Bearer $ETRACS_SYNC_TOKEN`, or by an
 * administrator or approver.
 */
export async function POST(req: Request) {
    if (process.env.PAYMENT_PROVIDER !== "etracs") return Response.json({ skipped: "PAYMENT_PROVIDER is not etracs" });
    if (!hasSyncToken(req)) {
        const session = await auth();
        if (!session?.user?.id) return Response.json({ error: "Unauthorized" }, { status: 401 });
        const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true } });
        if (user?.role !== "ADMIN" && user?.role !== "APPROVER") return Response.json({ error: "Forbidden" }, { status: 403 });
    }
    try {
        const catchUp = await catchUpGatewayEvents();
        const reissued = await reissueOutdatedBills();
        return Response.json({ ...catchUp, reissued });
    } catch (e) {
        const status = e instanceof GatewayError && e.status === 0 ? 503 : 502;
        return Response.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status });
    }
}

function hasSyncToken(req: Request) {
    const token = process.env.ETRACS_SYNC_TOKEN;
    const header = req.headers.get("authorization") ?? "";
    if (!token || !header.startsWith("Bearer ")) return false;
    const a = Buffer.from(header.slice(7));
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
}
