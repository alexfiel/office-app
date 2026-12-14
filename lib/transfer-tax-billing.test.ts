import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
    billLines,
    billOutdated,
    decideOrderUpdate,
    etracsReadiness,
    validConfigValue,
    etracsSyncSchedule,
    missingAccounts,
    orderAmount,
    managersCheckInstructions,
    MANAGERS_CHECK_PAYEE,
    orderIdFromRef,
    payerName,
    paymentNote,
    shortfallOf,
    WITHDRAW_REASON,
    type OrderState,
} from "./transfer-tax-billing";
import { code128Bars, code128Modules } from "./code128";
import { verifyWebhook } from "./etracs/signature";

const codes = { TRANSFER_TAX: "588-001", SURCHARGE: "588-002", INTEREST: "588-003" };

describe("bill lines", () => {
    it("tax, surcharge and interest add up to the total exactly", () => {
        const lines = billLines({ total: 1965.87, surcharge: 380.98, interest: 60.96 }, codes);
        assert.deepEqual(lines.map((l) => [l.code, l.amount, l.etracsItemCode]), [
            ["TRANSFER_TAX", 1523.93, "588-001"],
            ["SURCHARGE", 380.98, "588-002"],
            ["INTEREST", 60.96, "588-003"],
        ]);
        assert.equal(Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100), 196587);
    });
    it("leaves out zero penalties", () => {
        assert.deepEqual(billLines({ total: 500, surcharge: 0, interest: 0 }, codes).map((l) => l.code), ["TRANSFER_TAX"]);
    });
    it("reports amounts without an ETRACS account", () => {
        const lines = billLines({ total: 700, surcharge: 125, interest: 75 }, { TRANSFER_TAX: "588-001", SURCHARGE: " " });
        assert.deepEqual(missingAccounts(lines), ["Surcharge (25%)", "Interest (2% a month)"]);
    });
});

describe("outdated orders and shortfall", () => {
    const goodUntil = new Date(2026, 11, 14); // Dec 14 (local)
    it("is good through its last day, outdated the day after", () => {
        assert.equal(billOutdated(goodUntil, new Date(2026, 11, 14, 16, 59)), false);
        assert.equal(billOutdated(goodUntil, new Date(2026, 11, 15, 8, 0)), true);
    });
    it("shortfall is what was due on the payment day less what was paid, never negative", () => {
        assert.equal(shortfallOf(1935.39, 1965.87), 30.48);
        assert.equal(shortfallOf(2000, 1965.87), 0);
    });
});

describe("payer and references", () => {
    it("lists each transferee once", () => {
        assert.equal(payerName(["Juan Dela Cruz", " juan  dela cruz ", "Maria Santos", null, ""]), "Juan Dela Cruz; Maria Santos");
        assert.equal(payerName([]), "-");
    });
    it("takes the order id from the barcode", () => {
        assert.equal(orderIdFromRef("TT:PO123abc"), "PO123abc");
        assert.equal(orderIdFromRef("PO123abc"), "PO123abc");
    });
});

describe("gateway order updates", () => {
    const order = (o: Partial<OrderState>): OrderState => ({ id: "PO1", status: "OPEN", voidedAt: null, cancelReason: null, ...o });
    const pending = { status: "PENDING", externalRef: "TT:PO1" };
    const paid = { status: "PAID", externalRef: "TT:PO1" };
    const cancelled = { status: "CANCELLED", externalRef: "TT:PO1" };

    it("ignores orders that are not ours, flags a different order", () => {
        assert.equal(decideOrderUpdate(null, order({})), "ignore");
        assert.equal(decideOrderUpdate({ status: "PENDING", externalRef: "TT:PO9" }, order({})), "mismatch");
    });
    it("open: waits; open but cancelled here: cancels it in ETRACS", () => {
        assert.equal(decideOrderUpdate(pending, order({})), "pending");
        assert.equal(decideOrderUpdate({ status: "CANCELLED", externalRef: null }, order({})), "withdraw-stray");
    });
    it("paid: settles once; after a local cancel, staff review", () => {
        assert.equal(decideOrderUpdate(pending, order({ status: "PAID" })), "settle");
        assert.equal(decideOrderUpdate(paid, order({ status: "PAID" })), "unchanged");
        assert.equal(decideOrderUpdate(cancelled, order({ status: "PAID" })), "paid-after-cancel");
    });
    it("voided receipt reopens the transaction once", () => {
        assert.equal(decideOrderUpdate(paid, order({ status: "CANCELLED", voidedAt: "2026-12-14T08:00:00Z" })), "void");
        assert.equal(decideOrderUpdate(cancelled, order({ status: "CANCELLED", voidedAt: "2026-12-14T08:00:00Z" })), "unchanged");
    });
    it("cancelled in ETRACS closes a pending bill; our own cancellations are already recorded", () => {
        assert.equal(decideOrderUpdate(pending, order({ status: "CANCELLED", cancelReason: "Wrong payer" })), "cancel");
        assert.equal(decideOrderUpdate(pending, order({ status: "CANCELLED", cancelReason: WITHDRAW_REASON })), "unchanged");
    });
});

describe("payment line in the list", () => {
    const bill = (b: object) => ({ status: "PENDING", externalRef: "TT:PO1", orNumber: null, shortfall: null, cancelReason: null, ...b });
    it("manual provider: nothing for an approved transaction without bills", () => {
        assert.equal(paymentNote(null, "approved", "manual"), null);
    });
    it("etracs: order issued, not issued, paid, underpaid, voided", () => {
        assert.equal(paymentNote(bill({}), "approved", "etracs")?.label, "Order of payment issued");
        assert.equal(paymentNote(null, "approved", "etracs")?.label, "Order not issued");
        assert.equal(paymentNote(bill({ status: "PAID", orNumber: "1234567" }), "paid", "etracs")?.label, "Paid via ETRACS");
        assert.equal(paymentNote(bill({ status: "PAID", orNumber: "1234567", shortfall: "30.48" }), "paid", "etracs")?.label, "Underpaid ₱30.48");
        assert.equal(paymentNote(bill({ status: "CANCELLED", cancelReason: "RECEIPT_VOIDED", orNumber: "1234567" }), "approved", "etracs")?.tone, "warn");
        assert.equal(paymentNote(bill({}), "voided", "etracs"), null);
        assert.equal(paymentNote(bill({}), "pending approval", "etracs"), null);
    });
});

describe("sync schedule", () => {
    it("runs only with ETRACS and a token; default every 5 minutes", () => {
        assert.equal(etracsSyncSchedule({ PAYMENT_PROVIDER: "manual", ETRACS_SYNC_TOKEN: "t" }), null);
        assert.equal(etracsSyncSchedule({ PAYMENT_PROVIDER: "etracs" }), null);
        assert.equal(etracsSyncSchedule({ PAYMENT_PROVIDER: "etracs", ETRACS_SYNC_TOKEN: "t" })?.everyMs, 300_000);
        assert.equal(etracsSyncSchedule({ PAYMENT_PROVIDER: "etracs", ETRACS_SYNC_TOKEN: "t", ETRACS_SYNC_EVERY_MINUTES: "0" }), null);
    });
});

describe("Code 128 barcode", () => {
    it("encodes an ETRACS order reference with start, checksum and stop", () => {
        const m = code128Modules("TT:PO1");
        // start (11) + 6 characters (11 each) + checksum (11) + stop (13)
        assert.equal(m.length, 11 * 8 + 13);
        assert.ok(m.startsWith("11010010000")); // start code B
        assert.ok(m.endsWith("1100011101011")); // stop
    });
    it("bars as runs cover exactly the bar modules", () => {
        const m = code128Modules("TT:PO1");
        const covered = code128Bars("TT:PO1").reduce((s, [, w]) => s + w, 0);
        assert.equal(covered, [...m].filter((c) => c === "1").length);
    });
});

describe("webhook signature", () => {
    const secret = "whsec_" + Buffer.from("test-secret-key").toString("base64");
    const sign = (id: string, ts: number, body: string) =>
        `v1,${createHmac("sha256", Buffer.from("test-secret-key")).update(`${id}.${ts}.${body}`).digest("base64")}`;
    it("accepts a correct signature and rejects a changed body or old timestamp", () => {
        process.env.GATEWAY_WEBHOOK_SECRET = secret;
        const ts = Math.floor(Date.now() / 1000);
        const body = '{"type":"payment_order.paid"}';
        const h = (sig: string, t = ts) => new Headers({ "webhook-id": "msg_1", "webhook-timestamp": String(t), "webhook-signature": sig });
        assert.equal(verifyWebhook(h(sign("msg_1", ts, body)), body), true);
        assert.equal(verifyWebhook(h(sign("msg_1", ts, body)), body + " "), false);
        assert.equal(verifyWebhook(h(sign("msg_1", ts - 3600, body), ts - 3600), body), false);
        delete process.env.GATEWAY_WEBHOOK_SECRET;
    });
});

describe("etracsReadiness", () => {
    it("ready when the gateway, order type and all three accounts are set", () => {
        assert.deepEqual(etracsReadiness({ gateway: true, orderType: "PO-TT", accounts: codes }), { ready: true, missing: [] });
    });
    it("lists what is missing, in order; the connection is never required", () => {
        const r = etracsReadiness({ gateway: false, orderType: null, accounts: { ...codes, INTEREST: null } });
        assert.deepEqual(r, { ready: false, missing: ["Gateway connection", "Payment order type", "Interest (2% a month)"] });
    });
    it("a blank order type counts as missing", () => {
        assert.deepEqual(etracsReadiness({ gateway: true, orderType: "  ", accounts: codes }).missing, ["Payment order type"]);
    });
});

describe("etracsReadiness: order type the gateway does not allow", () => {
    it("is not ready when the saved type is not among this app's types", () => {
        const r = etracsReadiness({ gateway: true, orderType: "PO-OLD", orderTypeAllowed: false, accounts: codes });
        assert.deepEqual(r, { ready: false, missing: ["Payment order type not allowed for this app"] });
    });
    it("unknown (types not loaded) does not block", () => {
        assert.equal(etracsReadiness({ gateway: true, orderType: "PO-TT", orderTypeAllowed: null, accounts: codes }).ready, true);
    });
});

describe("validConfigValue", () => {
    it("connection: at most 50 characters (the gateway's limit)", () => {
        assert.equal(validConfigValue("CONNECTION", "a".repeat(50)), true);
        assert.equal(validConfigValue("CONNECTION", "a".repeat(51)), false);
    });
    it("payment order type: up to 100 characters, letters, digits and - _ . :", () => {
        assert.equal(validConfigValue("PAYMENT_ORDER_TYPE", "PO:" + "a".repeat(97)), true);
        assert.equal(validConfigValue("PAYMENT_ORDER_TYPE", "a".repeat(101)), false);
        assert.equal(validConfigValue("PAYMENT_ORDER_TYPE", "PO TT"), false);
    });
});

describe("orderAmount", () => {
    it("rounds a stored total to the centavo (older records keep many decimals; the gateway takes two)", () => {
        assert.equal(orderAmount("11724624.398509090900000000000000000000"), 11724624.4);
        assert.equal(orderAmount("587905.321874999900000000000000000000"), 587905.32);
        assert.equal(orderAmount(5647.9), 5647.9);
    });
});

describe("managersCheckInstructions", () => {
    it("names the payee and the exact amount", () => {
        assert.equal(MANAGERS_CHECK_PAYEE, "CITY TREASURER'S OFFICE - TAGBILARAN");
        assert.deepEqual(managersCheckInstructions("587,905.32"), [
            "PAYMENT BY MANAGER'S CHECK",
            "Payee: CITY TREASURER'S OFFICE - TAGBILARAN",
            "Amount: Php 587,905.32 (the Grand Total Tax Due)",
            "Present the check at the City Treasurer's Office with this computation sheet.",
        ]);
    });
});
