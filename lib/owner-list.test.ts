import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseOwners, renameTransfereeInOwners } from "./owner-list";

describe("parseOwners", () => {
    it("splits common separators and spouses", () => {
        assert.deepEqual(parseOwners("Juan Dela Cruz, Maria Santos; Pedro Reyes"), ["JUAN DELA CRUZ", "MARIA SANTOS", "PEDRO REYES"]);
        assert.deepEqual(parseOwners("SPS. JOSE RIZAL AND JOSEFINA BRACKEN"), ["JOSE RIZAL", "JOSEFINA BRACKEN"]);
        assert.deepEqual(parseOwners(""), []);
    });
});

describe("renameTransfereeInOwners", () => {
    it("share sale: corrects the vendee and keeps the other co-owners", () => {
        // After selling JUAN's share to PEDRO REYS (typo): owners are MARIA, ANA, PEDRO REYS
        const r = renameTransfereeInOwners("MARIA SANTOS, ANA CRUZ, PEDRO REYS", "PEDRO REYS", "PEDRO REYES");
        assert.equal(r, "MARIA SANTOS, ANA CRUZ, PEDRO REYES");
    });
    it("EJS: replaces the heirs listed as transferee, keeps surviving co-owners", () => {
        const r = renameTransfereeInOwners("MARIA SANTOS, HEIRS OF JUAN", "HEIRS OF JUAN", "LUIS SANTOS, ROSA SANTOS");
        assert.equal(r, "MARIA SANTOS, LUIS SANTOS, ROSA SANTOS");
    });
    it("whole sale: sole owner is renamed", () => {
        assert.equal(renameTransfereeInOwners("BUYER INC", "BUYER INC", "BUYER INCORPORATED"), "BUYER INCORPORATED");
    });
    it("no change when the transferee is unchanged (case and separators ignored)", () => {
        assert.equal(renameTransfereeInOwners("MARIA SANTOS, PEDRO REYES", "Pedro Reyes", "PEDRO REYES"), null);
    });
    it("portion sale: the seller's remaining land is left alone", () => {
        // The detail points at the original lot, which still belongs to the seller.
        assert.equal(renameTransfereeInOwners("SELLER CORP", "BUYER INC", "BUYER INCORPORATED"), null);
    });
    it("does not duplicate a name already on the list", () => {
        assert.equal(renameTransfereeInOwners("MARIA SANTOS, PEDRO REYS", "PEDRO REYS", "MARIA SANTOS"), "MARIA SANTOS");
    });
    it("ignores an empty new transferee", () => {
        assert.equal(renameTransfereeInOwners("MARIA SANTOS", "MARIA SANTOS", ""), null);
    });
});

import { ownerAfterTransfer } from "./owner-list";

describe("ownerAfterTransfer", () => {
    const heirs = "ROGER OMUS, VIRGINIA OMUS, MYRNA OMUS, HECTOR OMUS, PERLA OMUS";

    it("a split-off portion belongs to its transferee, even an existing co-owner (was blank)", () => {
        assert.equal(
            ownerAfterTransfer({ currentOwner: heirs, transferee: "Myrna Omus", transferor: heirs, splitPortion: true }),
            "MYRNA OMUS"
        );
    });
    it("whole transfer to a new owner: sole owner", () => {
        assert.equal(ownerAfterTransfer({ currentOwner: "SELLER CORP", transferee: "Buyer Inc", transferor: "SELLER CORP", splitPortion: false }), "BUYER INC");
    });
    it("whole transfer to an existing co-owner: transferors removed", () => {
        assert.equal(
            ownerAfterTransfer({ currentOwner: "ANA CRUZ, BEN CRUZ", transferee: "ANA CRUZ", transferor: "BEN CRUZ", splitPortion: false }),
            "ANA CRUZ"
        );
    });
    it("EJS / share sale: selected co-owners leave, transferee joins, others stay", () => {
        assert.equal(
            ownerAfterTransfer({
                currentOwner: "JUAN SANTOS, MARIA SANTOS, ANA SANTOS",
                transferee: "PEDRO REYES",
                transferor: "JUAN SANTOS",
                selectedOwners: ["JUAN SANTOS"],
                parsedOwners: ["JUAN SANTOS", "MARIA SANTOS", "ANA SANTOS"],
                splitPortion: false,
            }),
            "MARIA SANTOS, ANA SANTOS, PEDRO REYES"
        );
    });
});

describe("ownerAfterTransfer – adjudication", () => {
    const heirs = "ROGER OMUS, VIRGINIA OMUS, MYRNA OMUS, HECTOR OMUS, PERLA OMUS";
    it("whole lot adjudicated to a co-heir listed among the transferors: that heir owns it (was blank)", () => {
        assert.equal(ownerAfterTransfer({ currentOwner: heirs, transferee: "MYRNA OMUS", transferor: heirs, splitPortion: false }), "MYRNA OMUS");
    });
    it("co-owner buys out the others in a whole sale (transferor auto-filled with every owner)", () => {
        assert.equal(ownerAfterTransfer({ currentOwner: "ANA CRUZ, BEN CRUZ", transferee: "ANA CRUZ", transferor: "ANA CRUZ, BEN CRUZ", splitPortion: false }), "ANA CRUZ");
    });
    it("percent share: heir joins, co-heirs stay", () => {
        assert.equal(
            ownerAfterTransfer({ currentOwner: "ROGER OMUS, VIRGINIA OMUS", transferee: "Heirs of Juan", transferor: "ROGER OMUS, VIRGINIA OMUS", splitPortion: false, addTransfereeOnly: true }),
            "ROGER OMUS, VIRGINIA OMUS, HEIRS OF JUAN"
        );
        assert.equal(
            ownerAfterTransfer({ currentOwner: "ROGER OMUS, VIRGINIA OMUS", transferee: "ROGER OMUS", transferor: "VIRGINIA OMUS", splitPortion: false, addTransfereeOnly: true }),
            "ROGER OMUS, VIRGINIA OMUS"
        );
    });
});
