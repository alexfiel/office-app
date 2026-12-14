
/**
 * Client for the ETRACS Gateway (/home/cto/etracs-gateway), the only way this app reaches ETRACS.
 * Server-side only (reads the gateway secret). Same client as vehicleApp.
 *
 *   GATEWAY_URL            e.g. https://etracs-gateway.lgu.local
 *   GATEWAY_CLIENT_ID      from `pnpm clients create` on the gateway
 *   GATEWAY_CLIENT_SECRET
 *   GATEWAY_TIMEOUT_MS     default 30000
 *
 * Access tokens (OAuth2 client credentials, 15 min) are cached in memory and refreshed a minute
 * before they expire, or once on a 401.
 */

export type GatewayOrder = {
  id: string;
  refNo: string;
  typeId: string;
  connection: string;
  status: "OPEN" | "PAID" | "CANCELLED";
  amount: string;
  barcode: string | null;
  payerName: string;
  receipt: { number: string; date: string | null; type: string | null } | null;
  paidAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  voidedAt: string | null;
  stale: boolean;
};

export type GatewayEvent = { cursor?: string; id: string; type: string; timestamp: string; data: unknown };

/** A gateway error response (RFC 9457); `code` is the gateway's stable error code. */
export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

function config() {
  const url = process.env.GATEWAY_URL?.trim().replace(/\/+$/, "");
  const id = process.env.GATEWAY_CLIENT_ID?.trim();
  const secret = process.env.GATEWAY_CLIENT_SECRET?.trim();
  if (!url || !id || !secret) throw new GatewayError("The ETRACS gateway is not configured (GATEWAY_URL, GATEWAY_CLIENT_ID, GATEWAY_CLIENT_SECRET).", 0, "not_configured");
  return { url, id, secret, timeoutMs: Number(process.env.GATEWAY_TIMEOUT_MS ?? 30000) };
}

let cached: { token: string; until: number; key: string } | null = null;

async function token(force = false) {
  const c = config();
  const key = `${c.url}|${c.id}`;
  if (!force && cached && cached.key === key && Date.now() < cached.until) return cached.token;
  const res = await send(`${c.url}/oauth/token`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(c.id)}:${encodeURIComponent(c.secret)}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    timeoutMs: c.timeoutMs,
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !body.access_token) {
    throw new GatewayError(`Gateway sign-in failed: ${body.error_description ?? body.error ?? `HTTP ${res.status}`}`, res.status, body.error ?? "token_failed");
  }
  cached = { token: body.access_token, until: Date.now() + Math.max(30, (body.expires_in ?? 900) - 60) * 1000, key };
  return body.access_token;
}

async function send(url: string, init: RequestInit & { timeoutMs: number }) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs), cache: "no-store" });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new GatewayError(timedOut ? "The ETRACS gateway did not answer in time." : "Cannot reach the ETRACS gateway.", 0, timedOut ? "gateway_timeout" : "gateway_unreachable");
  }
}

async function call<T>(method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const c = config();
  for (let attempt = 0; ; attempt++) {
    const res = await send(`${c.url}${path}`, {
      method,
      headers: { authorization: `Bearer ${await token(attempt > 0)}`, accept: "application/json", ...(opts.body !== undefined ? { "content-type": "application/json" } : {}), ...opts.headers },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      timeoutMs: c.timeoutMs,
    });
    if (res.status === 401 && attempt === 0) continue; // token revoked or expired early: get a new one once
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new GatewayError(String(body.detail ?? `Gateway error (HTTP ${res.status}).`), res.status, String(body.code ?? "error"), body);
    return body as T;
  }
}

export type CreateOrderInput = {
  refNo: string;
  typeId: string;
  connection?: string;
  payer: { name: string; address: string };
  particulars?: string;
  items: { itemCode: string; amount: number; remarks?: string }[];
  expectedTotal?: number;
};

export type EtracsItemAccountHit = { id: string; code: string; title: string; type: string | null; fund: { code: string | null; title: string | null } };

export const gateway = {
  /** Idempotent: the same key and body always return the same order. */
  createOrder: (input: CreateOrderInput, idempotencyKey: string) => call<GatewayOrder>("POST", "/v1/payment-orders", { body: input, headers: { "idempotency-key": idempotencyKey } }),
  /** `fresh` makes the gateway ask ETRACS now instead of using its last check (if under ~10 s old). */
  getOrder: (id: string, opts: { fresh?: boolean } = {}) =>
    call<GatewayOrder>("GET", `/v1/payment-orders/${encodeURIComponent(id)}`, opts.fresh ? { headers: { "cache-control": "no-cache" } } : {}),
  ordersByRef: (refNo: string) => call<{ data: GatewayOrder[] }>("GET", `/v1/payment-orders?refNo=${encodeURIComponent(refNo)}`).then((r) => r.data),
  /** 409 already_paid carries the paid order in `body.order`. */
  cancelOrder: (id: string, reason: string) => call<GatewayOrder>("POST", `/v1/payment-orders/${encodeURIComponent(id)}/cancel`, { body: { reason } }),
  events: (after: string, limit = 100) => call<{ data: GatewayEvent[]; next: string; hasMore: boolean }>("GET", `/v1/events?after=${encodeURIComponent(after)}&limit=${limit}`),
  createWebhook: (url: string) => call<{ id: string; url: string; secret: string }>("POST", "/v1/webhooks", { body: { url } }),
  /** An ETRACS item account by code (the active one first) or ETRACS id (scope catalog:read); null if ETRACS has none. */
  itemAccount: (code: string) =>
    call<{ id: string; code: string; title: string; state: string | null; fund: { code: string | null; title: string | null } }>("GET", `/v1/item-accounts/${encodeURIComponent(code)}`).catch((e) => {
      if (e instanceof GatewayError && e.status === 404) return null;
      throw e;
    }),
  /** Active ETRACS item accounts whose code starts with `q` or whose title contains it (scope catalog:read). */
  searchItemAccounts: (q: string, limit = 20) =>
    call<{ data: EtracsItemAccountHit[] }>("GET", `/v1/item-accounts?q=${encodeURIComponent(q)}&limit=${limit}`).then((r) => r.data),
  /** Payment order types this client may use (scope catalog:read). */
  paymentOrderTypes: () => call<{ data: { id: string; title: string }[] }>("GET", "/v1/payment-order-types").then((r) => r.data),
  listWebhooks: () => call<{ data: { id: string; url: string; active: boolean; disabledReason: string | null }[] }>("GET", "/v1/webhooks"),
};

export { orderIdFromRef } from "@/lib/transfer-tax-billing";
