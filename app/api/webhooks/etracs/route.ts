import { verifyWebhook } from "@/lib/etracs/signature";
import { applyGatewayEvent } from "@/lib/payments/etracs-sync";

const MAX_BODY = 256 * 1024;

/**
 * POST /api/webhooks/etracs, called by the ETRACS Gateway when a transfer tax payment order is paid,
 * cancelled or has its receipt voided (Standard Webhooks signature, GATEWAY_WEBHOOK_SECRET).
 *
 * The update is applied before answering: a 2xx means it is recorded; on an error the gateway
 * retries. Repeats are harmless (applyGatewayOrder only acts on real changes).
 */
export async function POST(req: Request) {
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > MAX_BODY) return new Response("Payload too large", { status: 413 });
    const raw = await req.text();
    if (raw.length > MAX_BODY) return new Response("Payload too large", { status: 413 });
    if (!verifyWebhook(req.headers, raw)) return new Response("Invalid signature", { status: 401 });

    let event: { id?: string; type?: string; data?: unknown };
    try {
        event = JSON.parse(raw);
    } catch {
        return new Response("Invalid JSON", { status: 400 });
    }
    if (typeof event.type !== "string") return new Response("Missing type", { status: 400 });

    try {
        const result = await applyGatewayEvent({ type: event.type, data: event.data }, "webhook");
        return Response.json({ received: true, result });
    } catch (e) {
        console.error("ETRACS webhook failed", { id: event.id, type: event.type, error: e instanceof Error ? e.message : e });
        return new Response("Processing failed", { status: 500 });
    }
}
