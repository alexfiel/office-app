// End-to-end: office-app ETRACS code ↔ real ETRACS Gateway ↔ fake ETRACS. Test database only.
import http from "node:http";
import { readFileSync } from "node:fs";

const S = "/tmp";
const OA = "/home/cto/ctoApp/office-app";
const creds = JSON.parse(readFileSync(`${S}/etracs-e2e-client.json`, "utf8"));
Object.assign(process.env, {
    PAYMENT_PROVIDER: "etracs",
    GATEWAY_URL: "http://127.0.0.1:18190",
    GATEWAY_CLIENT_ID: creds.clientId,
    GATEWAY_CLIENT_SECRET: creds.secret,
    ETRACS_PAYMENTORDER_TYPE: "VEHICLE",
    ETRACS_PAYMENTORDER_CONNECTION: "vehicle",
    ETRACS_ITEM_TRANSFER_TAX: "588-001",
    ETRACS_ITEM_SURCHARGE: "588-002",
    ETRACS_ITEM_INTEREST: "425-0025",
    ETRACS_SYNC_TOKEN: "e2e-sync-token",
});

async function main() {
    const { prisma } = await import(`${OA}/lib/prisma`);
    const [{ db }] = (await prisma.$queryRawUnsafe("select current_database() as db")) as { db: string }[];
    if (db !== "office_app_e2e") throw new Error(`REFUSING: connected to ${db}, not office_app_e2e`);
    console.log(`database: ${db}`);

    const { rebuildTransferTaxTotals } = await import(`${OA}/lib/transfer-tax-service`);
    const bills = await import(`${OA}/lib/payments/transfer-tax-bills`);
    const sync = await import(`${OA}/lib/payments/etracs-sync`);
    const { gateway } = await import(`${OA}/lib/etracs/gateway`);
    const webhookRoute = await import(`${OA}/app/api/webhooks/etracs/route`);

    let pass = 0, fail = 0;
    const check = (name: string, ok: boolean, info?: unknown) => {
        if (ok) pass++; else fail++;
        console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && info !== undefined ? `  → ${JSON.stringify(info)}` : ""}`);
    };
    const ctl = async (path: string) => (await fetch(`http://127.0.0.1:18191${path}`)).json();
    const objidOf = (ref: string | null) => (ref ?? "").slice((ref ?? "").lastIndexOf(":") + 1);

    // Webhook receiver: the gateway delivers here; we hand the request to office-app's real route handler.
    const received: { body: string; headers: Record<string, string>; status: number; result: string }[] = [];
    const rx = http.createServer((req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
            const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, String(v)]));
            const r: Response = await webhookRoute.POST(new Request("http://127.0.0.2:18192/api/webhooks/etracs", { method: "POST", headers, body }));
            const text = await r.text();
            received.push({ body, headers, status: r.status, result: text });
            res.statusCode = r.status;
            res.end(text);
        });
    });
    await new Promise<void>((r) => rx.listen(18192, "127.0.0.2", r));
    const deliver = async () => { await ctl("/poll"); await ctl("/deliver"); };

    // ── Seed (synthetic) ────────────────────────────────────────────────
    await prisma.$executeRawUnsafe(`TRUNCATE "PaymentEventLog","TransferTaxBill","capturedPayment","NewTransferTaxDetails","NewTransferTax","NotarialDocument","RealProperty","EtracsAccount","GatewaySyncState","User" CASCADE`);
    const user = await prisma.user.create({ data: { name: "E2E Assessor", email: "e2e@test.local", password: "x", designation: "Tester", role: "ADMIN" } });
    let n = 0;
    async function makeTax(opts: { notarial: string; computed: string; transferee: string; mv: number }) {
        n++;
        const prop = await prisma.realProperty.create({ data: { objid: `E2E-RP-${n}`, pin: `PIN-${n}`, taxdecnumber: `TD-${n}`, owner: opts.transferee, rputype: "land", barangay: "Cogon", classcode: "RES", area: 300, marketValue: opts.mv, userId: user.id } });
        const doc = await prisma.notarialDocument.create({ data: { documentName: `Deed of Sale ${n}`, documentType: "Notarial", documentNumber: `Doc No. ${n}; Page No. 1; Book No. 1`, notarialDate: new Date(opts.notarial), notarizedBy: "Atty. Test", document_url: "", userId: user.id } });
        const tax = await prisma.newTransferTax.create({
            data: {
                t_controlNumber: `E2E-${String(n).padStart(4, "0")}`, t_NotarialId: doc.id, t_DateCompute: new Date(opts.computed), t_validity: new Date(opts.computed),
                t_paymentReference: `E2E-REF-${n}`, t_remarks: "", t_userId: user.id, t_status: "approved",
                t_transfertaxdetails: { create: [{ nt_transferee: opts.transferee, nt_transferror: "Seller Test", nt_transactiontype: "Deed of Sale", nt_taxdecnumber: `TD-${n}`, nt_lotnumber: `L-${n}`, nt_area: 300, nt_marketvalue: opts.mv, nt_considerationvalue: opts.mv / 2, nt_userid: user.id, nt_realpropertyid: prop.id }] },
            },
        });
        await rebuildTransferTaxTotals(prisma, tax.id, new Date(opts.computed));
        return prisma.newTransferTax.findUniqueOrThrow({ where: { id: tax.id } });
    }
    const latestBill = (id: string) => prisma.transferTaxBill.findFirst({ where: { transferTaxId: id }, orderBy: { createdAt: "desc" } });
    const pendingBills = (id: string) => prisma.transferTaxBill.findMany({ where: { transferTaxId: id, status: "PENDING" } });

    // ── 0. Gateway connection, item accounts, webhook registration ─────
    const acct = await gateway.itemAccount("588-001");
    check("item account lookup through the gateway (Settings check)", acct?.title === "Franchise Fee", acct);
    const search = await gateway.searchItemAccounts("permit");
    check("item account search through the gateway", search.some((a: { code: string }) => a.code === "588-002"), search);
    const wh = await gateway.createWebhook("http://127.0.0.2:18192/api/webhooks/etracs");
    process.env.GATEWAY_WEBHOOK_SECRET = wh.secret;
    check("webhook registered, signing secret returned", wh.secret?.startsWith("whsec_"), wh);

    // ── 1. Approve → order issued; second issue reuses it ──────────────
    const t1 = await makeTax({ notarial: "2026-12-01", computed: "2026-12-14T09:00:00+08:00", transferee: "Juan Dela Cruz", mv: 1_000_000 });
    const i1 = await bills.issueBill(t1.id, user.id);
    const b1 = await latestBill(t1.id);
    let et = await ctl("/etracs");
    check("order issued: bill PENDING with ETRACS barcode", i1.issued && b1?.status === "PENDING" && !!b1.externalRef?.includes(":"), { i1, b1 });
    check("order amount = transaction total", Number(b1?.amount) === Number(t1.t_TotalAmountDue), { bill: b1?.amount, tax: t1.t_TotalAmountDue });
    check("ETRACS received the order with payer, item codes and amounts", et.open.includes(objidOf(b1!.externalRef)) && JSON.stringify(et.lastCreate).includes("588-001") && JSON.stringify(et.lastCreate).includes("Juan Dela Cruz"), et.lastCreate);
    const i1b = await bills.issueBill(t1.id, user.id);
    et = await ctl("/etracs");
    check("issuing again reuses the open order (no second order)", i1b.issued && i1b.reused && et.open.length === 1, { i1b, et });

    // ── 2. Cashier pays in ETRACS → webhook → paid, mode Online ───────
    await ctl(`/pay?objid=${objidOf(b1!.externalRef)}&receipt=8812345`);
    await deliver();
    const t1p = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t1.id }, include: { capturedPayment: true } });
    const b1p = await latestBill(t1.id);
    check("webhook delivered and accepted (signature checked)", received.length === 1 && received[0].status === 200 && received[0].result.includes("PAID"), received.map((r) => [r.status, r.result]));
    check("transaction paid", t1p.t_status === "paid" && t1p.t_paymentStatus === "paid", t1p.t_status);
    check("receipt written: OR 8812345, mode Online, no staff user", t1p.capturedPayment?.cp_receiptnumber === "8812345" && t1p.capturedPayment?.cp_modeOfPayment === "Online" && t1p.capturedPayment?.cp_UserId === null, t1p.capturedPayment);
    check("bill PAID with OR and amount", b1p?.status === "PAID" && b1p.orNumber === "8812345" && Number(b1p.paidAmount) === Number(b1p.amount) && b1p.shortfall === null, b1p);

    // ── 3. Same webhook again → no change; forged webhook → 401 ────────
    const replay: Response = await webhookRoute.POST(new Request("http://x/api/webhooks/etracs", { method: "POST", headers: received[0].headers, body: received[0].body }));
    const replayText = await replay.text();
    check("replayed webhook is harmless (UNCHANGED)", replay.status === 200 && replayText.includes("UNCHANGED"), replayText);
    const forged: Response = await webhookRoute.POST(new Request("http://x/api/webhooks/etracs", { method: "POST", headers: received[0].headers, body: received[0].body.replace("8812345", "9999999") }));
    check("tampered webhook rejected (401)", forged.status === 401, forged.status);

    // ── 4. Receipt voided in ETRACS → unpaid again ─────────────────────
    await ctl(`/void?objid=${objidOf(b1!.externalRef)}`);
    await deliver();
    const t1v = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t1.id }, include: { capturedPayment: true } });
    const b1v = await latestBill(t1.id);
    check("voided receipt: transaction back to approved / unpaid", t1v.t_status === "approved" && t1v.t_paymentStatus === "unpaid", t1v.t_status);
    check("voided receipt: captured payment removed, bill keeps OR, reason RECEIPT_VOIDED", !t1v.capturedPayment && b1v?.cancelReason === "RECEIPT_VOIDED" && b1v.orNumber === "8812345", b1v);
    const i1c = await bills.issueBill(t1.id, user.id);
    check("a new order can be issued after the void", i1c.issued && !i1c.reused, i1c);

    // ── 5. Edit / return for revision → open order cancelled first ─────
    const t2 = await makeTax({ notarial: "2026-12-02", computed: "2026-12-14T09:00:00+08:00", transferee: "Maria Santos", mv: 500_000 });
    await bills.issueBill(t2.id, user.id);
    const b2 = await latestBill(t2.id);
    const w2 = await bills.withdrawOrMessage(t2.id, user.id, { note: "Assessment edited" });
    et = await ctl("/etracs");
    const b2w = await latestBill(t2.id);
    check("withdraw: order cancelled in ETRACS, bill CANCELLED", w2 === null && et.cancelled.includes(objidOf(b2!.externalRef)) && b2w?.status === "CANCELLED" && b2w.cancelReason === "WITHDRAWN", { w2, b2w, et });
    const before5 = received.length;
    await deliver();
    const lastResult = received.slice(before5).map((r) => r.result);
    check("our own cancellation's webhook changes nothing", lastResult.every((r) => r.includes("UNCHANGED")), lastResult);

    // ── 6. Collected before the void/edit reached ETRACS → recorded, action stops
    const t3 = await makeTax({ notarial: "2026-12-03", computed: "2026-12-14T09:00:00+08:00", transferee: "Pedro Reyes", mv: 750_000 });
    await bills.issueBill(t3.id, user.id);
    const b3 = await latestBill(t3.id);
    await ctl(`/pay?objid=${objidOf(b3!.externalRef)}&receipt=8812399`); // cashier collects; no webhook yet
    const w3 = await bills.withdrawOrMessage(t3.id, user.id, { note: "Transaction voided" });
    const t3p = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t3.id }, include: { capturedPayment: true } });
    check("void blocked: 'Already paid … OR 8812399', receipt recorded", !!w3 && w3.includes("8812399") && t3p.t_status === "paid" && t3p.capturedPayment?.cp_receiptnumber === "8812399", { w3, status: t3p.t_status });
    await deliver(); // the paid webhook arrives later
    check("late paid webhook for it is harmless", received.at(-1)!.result.includes("UNCHANGED"), received.at(-1)?.result);

    // ── 7. Cancelled by the treasurer in ETRACS ────────────────────────
    const t5 = await makeTax({ notarial: "2026-12-04", computed: "2026-12-14T09:00:00+08:00", transferee: "Ana Lim", mv: 300_000 });
    await bills.issueBill(t5.id, user.id);
    const b5 = await latestBill(t5.id);
    await ctl(`/cancel-in-etracs?objid=${objidOf(b5!.externalRef)}`);
    await deliver();
    const b5c = await latestBill(t5.id);
    check("cancelled in ETRACS: bill ETRACS_CANCELLED via webhook", b5c?.status === "CANCELLED" && b5c.cancelReason === "ETRACS_CANCELLED", { b5c, last: received.at(-1)?.result });

    // ── 8. Missed webhook → catch-up feed via the sync route ──────────
    const t4 = await makeTax({ notarial: "2026-12-05", computed: "2026-12-14T09:00:00+08:00", transferee: "Jose Cruz", mv: 400_000 });
    await bills.issueBill(t4.id, user.id);
    const b4 = await latestBill(t4.id);
    await ctl(`/pay?objid=${objidOf(b4!.externalRef)}&receipt=8812400`);
    await ctl("/poll"); // gateway records the event, but no delivery (webhook "missed")
    let syncRoute: { POST: (r: Request) => Promise<Response> } | null = null;
    try {
        syncRoute = await import(`${OA}/app/api/payments/etracs/sync/route`);
    } catch (e) {
        console.log(`(sync route could not be loaded outside Next: ${e instanceof Error ? e.message.split("\n")[0] : e}; calling the same functions directly)`);
    }
    let syncBody: any;
    if (syncRoute) {
        const r = await syncRoute.POST(new Request("http://x/api/payments/etracs/sync", { method: "POST", headers: { authorization: "Bearer e2e-sync-token" } }));
        syncBody = await r.json();
        // A wrong token falls through to the sign-in check, which needs a running Next.js request (no session here).
        let refused = false;
        try {
            const bad = await syncRoute.POST(new Request("http://x/api/payments/etracs/sync", { method: "POST", headers: { authorization: "Bearer wrong" } }));
            refused = bad.status === 401 || bad.status === 403;
        } catch (e) {
            refused = String(e).includes("outside a request scope");
        }
        check("sync route does not accept a wrong token (falls to sign-in check)", refused);
    } else {
        syncBody = { ...(await sync.catchUpGatewayEvents()), reissued: await sync.reissueOutdatedBills() };
    }
    const t4p = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t4.id }, include: { capturedPayment: true } });
    check("catch-up feed recorded the missed payment", t4p.t_status === "paid" && t4p.capturedPayment?.cp_receiptnumber === "8812400", { syncBody, status: t4p.t_status });
    check("catch-up replays of older events change nothing else", (syncBody.counts?.PAID ?? 0) === 1, syncBody.counts);

    // ── 9. Validity already passed at approval → recomputed, then outdated order reissued
    const t6 = await makeTax({ notarial: "2026-09-01", computed: "2026-10-01T09:00:00+08:00", transferee: "Rosa Tan", mv: 600_000 });
    const oldTotal = Number(t6.t_TotalAmountDue);
    await bills.issueBill(t6.id, user.id);
    const t6r = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t6.id } });
    const b6 = await latestBill(t6.id);
    check("past validity: recomputed as of today before issuing (penalties grew)", Number(t6r.t_TotalAmountDue) > oldTotal && Number(b6?.amount) === Number(t6r.t_TotalAmountDue) && t6r.t_validity > new Date(), { oldTotal, newTotal: t6r.t_TotalAmountDue, validity: t6r.t_validity });
    const lines = (b6?.breakdown as any[]) ?? [];
    check("bill lines: tax, surcharge, interest to their accounts", lines.map((l) => l.etracsItemCode).join(",") === "588-001,588-002,425-0025", lines);
    await prisma.transferTaxBill.update({ where: { id: b6!.id }, data: { goodUntil: new Date("2026-12-10") } }); // pretend its day has passed
    const re = await sync.reissueOutdatedBills();
    const b6n = await latestBill(t6.id);
    et = await ctl("/etracs");
    check("outdated order reissued: old cancelled in ETRACS, new one open", re.reissued === 1 && b6n!.id !== b6!.id && b6n!.status === "PENDING" && et.cancelled.includes(objidOf(b6!.externalRef)) && et.open.includes(objidOf(b6n!.externalRef)), { re, et });
    check("only one open order for the transaction", (await pendingBills(t6.id)).length === 1);

    // ── 10. Old order collected after the amount went up → accepted, shortfall flagged
    const t7 = await makeTax({ notarial: "2026-11-20", computed: "2026-12-14T09:00:00+08:00", transferee: "Leo Uy", mv: 800_000 });
    await bills.issueBill(t7.id, user.id);
    const b7 = await latestBill(t7.id);
    await bills.settleBill(b7!.id, { orNumber: "8812500", paidAt: new Date("2027-03-15T10:00:00+08:00"), amount: Number(b7!.amount), source: "ETRACS cashreceipt" }, null);
    const b7p = await latestBill(t7.id);
    const t7p = await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t7.id } });
    check("late collection accepted (paid) with shortfall recorded", t7p.t_status === "paid" && Number(b7p?.shortfall) > 0, { shortfall: b7p?.shortfall, amount: b7p?.amount });

    // ── 11. Staff "Check ETRACS"
    const t8 = await makeTax({ notarial: "2026-12-06", computed: "2026-12-14T09:00:00+08:00", transferee: "Carla Go", mv: 200_000 });
    await bills.issueBill(t8.id, user.id);
    const c1 = await sync.syncTransferTaxBill(t8.id, user.id);
    check("Check ETRACS on an open order: PENDING", c1.result === "PENDING", c1);
    await ctl(`/pay?objid=${objidOf((await latestBill(t8.id))!.externalRef)}&receipt=8812600`);
    const c2 = await sync.syncTransferTaxBill(t8.id, user.id);
    check("Check ETRACS after the cashier collected: PAID recorded", c2.result === "PAID" && (await prisma.newTransferTax.findUniqueOrThrow({ where: { id: t8.id } })).t_status === "paid", c2);

    // ── 12. Event log
    const actions = (await prisma.paymentEventLog.findMany({ select: { action: true } })).map((e: { action: string }) => e.action);
    const need = ["bill.issued", "bill.paid", "bill.receipt_voided", "bill.withdrawn", "bill.cancelled_in_etracs", "bill.shortfall", "transaction.recomputed_for_order"];
    check("event log has every kind of event", need.every((a) => actions.includes(a)), need.filter((a) => !actions.includes(a)));

    console.log(`\n${pass} passed, ${fail} failed`);
    rx.close();
    await prisma.$disconnect();
    process.exit(fail ? 1 : 0);
}
main().catch((e) => {
    console.error("E2E ERROR:", e);
    process.exit(2);
});
