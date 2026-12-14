import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verifies a gateway webhook (Standard Webhooks: HMAC-SHA256 over `${id}.${timestamp}.${body}`).
 * GATEWAY_WEBHOOK_SECRET may hold two comma-separated secrets while rotating.
 */
export function verifyWebhook(headers: Headers, rawBody: string, toleranceSec = 300) {
  const secrets = (process.env.GATEWAY_WEBHOOK_SECRET ?? "").split(",").map((s) => s.trim()).filter((s) => s.startsWith("whsec_"));
  const id = headers.get("webhook-id");
  const ts = Number(headers.get("webhook-timestamp"));
  const sigs = headers.get("webhook-signature");
  if (!secrets.length || !id || !sigs || !Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > toleranceSec) return false;
  return secrets.some((secret) => {
    const key = Buffer.from(secret.slice("whsec_".length), "base64");
    const want = Buffer.from(`v1,${createHmac("sha256", key).update(`${id}.${ts}.${rawBody}`).digest("base64")}`);
    return sigs.split(" ").some((s) => {
      const got = Buffer.from(s);
      return got.length === want.length && timingSafeEqual(got, want);
    });
  });
}
