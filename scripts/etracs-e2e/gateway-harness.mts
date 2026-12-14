// Test-only: fake ETRACS + real ETRACS Gateway (in-process) + poller/deliverer + a control port.
import http from "node:http";
import { writeFileSync } from "node:fs";
const G = "/home/cto/etracs-gateway";
const { startMockEtracs } = await import(`${G}/test/mock-etracs.ts`);
const { makeApp, makeClient, resetDb } = await import(`${G}/test/helpers.ts`);
const { orderStates } = await import(`${G}/src/services/state.ts`);
const { createPoller } = await import(`${G}/src/workers/poller.ts`);
const { createDeliverer } = await import(`${G}/src/workers/deliverer.ts`);

if (!String(process.env.TEST_DATABASE_URL).includes("etracs_gateway_e2e")) throw new Error("refusing: TEST_DATABASE_URL must be the e2e database");

const etracs = await startMockEtracs();
const kit = await makeApp(etracs.url, { RATE_LIMIT_TOKEN_PER_MINUTE: "1000", RATE_LIMIT_CREATE_PER_MINUTE: "1000", RATE_LIMIT_PER_MINUTE: "5000" });
const { app, db } = kit;
await resetDb(db);
const client = await makeClient(db, {
  name: "Transfer Tax (e2e)",
  scopes: ["orders:create", "orders:read", "orders:cancel", "catalog:read", "webhooks:manage"],
  allowedTypeIds: ["VEHICLE"],
  allowedConnections: ["vehicle"],
  allowedWebhookHosts: ["127.0.0.2:18192"],
});
const apply = orderStates({ db, tzOffset: "+08:00", voidWatchDays: 30 });
const poll = createPoller({ db, etracs: kit.etracs, apply, batchSize: 50, concurrency: 4, log: app.log });
const deliver = createDeliverer({ db, box: kit.webhooks.box, send: kit.webhooks.send, batchSize: 50, concurrency: 4, log: app.log });
await app.listen({ port: 18190, host: "127.0.0.1" });
writeFileSync("/tmp/etracs-e2e-client.json", JSON.stringify({ clientId: client.clientId, secret: client.secret }));

const ctl = http.createServer(async (req, res) => {
  const u = new URL(req.url!, "http://x");
  const objid = u.searchParams.get("objid") ?? "";
  try {
    let out: unknown = { ok: true };
    switch (u.pathname) {
      case "/pay": etracs.pay(objid, u.searchParams.get("receipt") ?? "8812345"); break;
      case "/void": etracs.voidReceipt(objid); break;
      case "/cancel-in-etracs": {
        const o = etracs.state.open.get(objid);
        etracs.state.open.delete(objid);
        etracs.state.cancelled.set(objid, { ...o, remarks: "Cancelled by the treasurer", dtcancelled: "2026-12-08 11:30:00" });
        break;
      }
      case "/poll":
        await db.paymentOrder.updateMany({ where: { nextCheckAt: { not: null } }, data: { nextCheckAt: new Date(Date.now() - 1000) } });
        out = await poll();
        break;
      case "/deliver":
        await db.webhookDelivery.updateMany({ where: { status: { in: ["PENDING", "RETRYING"] } }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
        out = await deliver();
        break;
      case "/etracs":
        out = { open: [...etracs.state.open.keys()], paid: [...etracs.state.paid.keys()], cancelled: [...etracs.state.cancelled.keys()], lastCreate: etracs.state.calls.filter((c: any) => c.call === "PaymentOrderService.create").at(-1)?.args[0] };
        break;
      case "/deliveries":
        out = await db.webhookDelivery.findMany({ select: { status: true, attempts: true, lastStatusCode: true, lastError: true } }).catch((e: Error) => ({ error: e.message }));
        break;
      default: res.statusCode = 404;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
  }
});
ctl.listen(18191, "127.0.0.1", () => console.log("HARNESS READY gateway=http://127.0.0.1:18190 etracs(fake)=" + etracs.url));
