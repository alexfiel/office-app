import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { correctionError, diffNotarialFields, formatDocumentNumber, parseDocumentNumber, type NotarialFields } from "./notarial-document";

const before: NotarialFields = {
    documentName: "Deed of Absolute Sale",
    documentType: "Notarial",
    documentNumber: "Doc No. 45; Page No. 22; Book No. 1",
    notarialDate: "2026-06-02",
    notarizedBy: "ATTY. MIGUEL JAUN",
};
const reason = "Doc No. misread from the scanned copy; the deed shows 46.";

describe("document numbers", () => {
    it("round-trips the notarial format", () => {
        const p = parseDocumentNumber("Doc No. 52; Page No. 2; Book No. XXI");
        assert.deepEqual(p, { docNo: "52", pageNo: "2", bookNo: "XXI", caseNo: "" });
        assert.equal(formatDocumentNumber("Notarial", p), "Doc No. 52; Page No. 2; Book No. XXI");
    });
    it("round-trips the court format", () => {
        const p = parseDocumentNumber("Case No. R-123");
        assert.equal(p.caseNo, "R-123");
        assert.equal(formatDocumentNumber("Court", p), "Case No. R-123");
    });
    it("keeps an unknown format whole", () => {
        assert.equal(parseDocumentNumber("Series of 2020 #5").docNo, "Series of 2020 #5");
    });
});

describe("diffNotarialFields", () => {
    it("lists only changed fields, ignoring extra spaces", () => {
        const after = { ...before, documentNumber: "Doc No. 46; Page No. 22; Book No. 1", notarizedBy: " ATTY.  MIGUEL JAUN " };
        const d = diffNotarialFields(before, after);
        assert.equal(d.length, 1);
        assert.equal(d[0].field, "documentNumber");
        assert.equal(d[0].oldValue, "Doc No. 45; Page No. 22; Book No. 1");
    });
});

describe("correctionError", () => {
    const today = "2026-12-14";
    it("accepts a valid correction with a reason", () => {
        assert.equal(correctionError(before, { ...before, notarialDate: "2026-06-12" }, reason, today), null);
    });
    it("requires a change and a reason", () => {
        assert.match(correctionError(before, before, reason, today)!, /Nothing was changed/);
        assert.match(correctionError(before, { ...before, notarizedBy: "ATTY. MIGUEL JUAN" }, "typo", today)!, /Explain the correction/);
    });
    it("rejects future dates, missing parts and unknown types", () => {
        assert.match(correctionError(before, { ...before, notarialDate: "2027-01-05" }, reason, today)!, /future/);
        assert.match(correctionError(before, { ...before, documentNumber: "Doc No. 46; Page No. ; Book No. 1" }, reason, today)!, /Doc, Page and Book/);
        assert.match(correctionError(before, { ...before, documentType: "Court", documentNumber: "Case No. " }, reason, today)!, /case number/);
        assert.match(correctionError(before, { ...before, documentType: "Letter" }, reason, today)!, /document type/);
        assert.match(correctionError(before, { ...before, notarialDate: "2026-02-30x" }, reason, today)!, /valid notarial date/);
    });
});

import { canCorrectNotarialDate, canCorrectNotarialDocument } from "./notarial-document";

describe("who may correct a notarial document", () => {
    const doc = { documentCreatorId: "u-encoder", computationCreatorIds: ["u-encoder", "u-second"] };
    it("the creator of the computation or document", () => {
        assert.equal(canCorrectNotarialDocument({ ...doc, role: "USER", userId: "u-encoder" }), true);
        assert.equal(canCorrectNotarialDocument({ ...doc, role: "USER", userId: "u-second" }), true);
    });
    it("not other staff, even approvers", () => {
        assert.equal(canCorrectNotarialDocument({ ...doc, role: "USER", userId: "u-other" }), false);
        assert.equal(canCorrectNotarialDocument({ ...doc, role: "APPROVER", userId: "u-other" }), false);
    });
    it("administrators can override", () => {
        assert.equal(canCorrectNotarialDocument({ ...doc, role: "ADMIN", userId: "u-admin" }), true);
    });
    it("paid: only an administrator may correct the date", () => {
        assert.equal(canCorrectNotarialDate("USER", false), true);
        assert.equal(canCorrectNotarialDate("USER", true), false);
        assert.equal(canCorrectNotarialDate("ADMIN", true), true);
    });
});
