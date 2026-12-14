import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkUserChange, loginCandidate, needsRecheck, normalizeEmail, refreshToken, validateNewUser } from "./user-admin";

const base = { actorId: "a1", targetId: "a2", targetRole: "ADMIN", targetActive: true, activeAdmins: 2 };

describe("checkUserChange", () => {
    it("an admin cannot disable their own account", () => {
        assert.equal(checkUserChange({ ...base, targetId: "a1", change: { isActive: false } }), "You cannot disable your own account.");
    });
    it("an admin cannot remove their own admin role", () => {
        assert.equal(checkUserChange({ ...base, targetId: "a1", change: { role: "USER" } }), "You cannot remove your own admin role.");
    });
    it("the last active admin cannot be disabled or demoted by another admin", () => {
        const msg = "There must be at least one active administrator.";
        assert.equal(checkUserChange({ ...base, activeAdmins: 1, change: { isActive: false } }), msg);
        assert.equal(checkUserChange({ ...base, activeAdmins: 1, change: { role: "APPROVER" } }), msg);
    });
    it("allowed: another admin when two are active, any non-admin, enabling, keeping the admin role", () => {
        assert.equal(checkUserChange({ ...base, change: { isActive: false } }), null);
        assert.equal(checkUserChange({ ...base, targetRole: "USER", activeAdmins: 1, change: { isActive: false, role: "APPROVER" } }), null);
        assert.equal(checkUserChange({ ...base, targetActive: false, activeAdmins: 1, change: { isActive: true } }), null);
        assert.equal(checkUserChange({ ...base, targetId: "a1", activeAdmins: 1, change: { role: "ADMIN" } }), null);
    });
    it("a disabled admin does not count: demoting them is allowed with one active admin", () => {
        assert.equal(checkUserChange({ ...base, targetActive: false, activeAdmins: 1, change: { role: "USER" } }), null);
    });
});

describe("validateNewUser", () => {
    const ok = { name: " Ana Cruz ", email: " Ana@Example.COM ", designation: " Clerk ", role: "USER", password: "secret12" };
    it("trims and lower-cases the email", () => {
        assert.deepEqual(validateNewUser(ok), {
            value: { name: "Ana Cruz", email: "ana@example.com", designation: "Clerk", role: "USER", password: "secret12" },
        });
    });
    it("rejects empty name, bad email, unknown role, short password", () => {
        assert.deepEqual(validateNewUser({ ...ok, name: "  " }), { error: "Enter a name." });
        assert.deepEqual(validateNewUser({ ...ok, email: "ana@" }), { error: "Enter a valid email address." });
        assert.deepEqual(validateNewUser({ ...ok, role: "BOSS" }), { error: "Unknown role." });
        assert.deepEqual(validateNewUser({ ...ok, password: "1234567" }), { error: "The password must have at least 8 characters." });
    });
});

describe("needsRecheck", () => {
    it("rechecks the account at most once a minute", () => {
        assert.equal(needsRecheck(undefined, 1000), true);
        assert.equal(needsRecheck(0, 59_999), false);
        assert.equal(needsRecheck(0, 60_000), true);
    });
});

describe("normalizeEmail", () => {
    it("trims and lower-cases", () => {
        assert.equal(normalizeEmail("  Ana.Cruz@City.GOV "), "ana.cruz@city.gov");
    });
});

describe("loginCandidate", () => {
    const ana = { id: "u1" };
    it("an exact match wins", () => {
        assert.equal(loginCandidate(ana, [{ id: "u2" }, { id: "u3" }]), ana);
    });
    it("otherwise the one case-insensitive match; none when there are several", () => {
        assert.deepEqual(loginCandidate(null, [{ id: "u2" }]), { id: "u2" });
        assert.equal(loginCandidate(null, [{ id: "u2" }, { id: "u3" }]), null);
        assert.equal(loginCandidate(null, []), null);
    });
});

describe("refreshToken", () => {
    const account = { isActive: true, role: "APPROVER", name: "Ana", designation: "Clerk", mustChangePassword: false };
    const token = { id: "u1", role: "USER", mustChangePassword: true, checkedAt: 0 };
    it("within the minute and not forced: the token is kept without reading the account", async () => {
        let reads = 0;
        const t = await refreshToken({ ...token }, { now: 59_999, force: false, load: async () => (reads++, account) });
        assert.equal(reads, 0);
        assert.equal(t?.mustChangePassword, true);
    });
    it("forced (the page asked): re-reads at once, so a changed password clears the flag", async () => {
        const t = await refreshToken({ ...token }, { now: 1_000, force: true, load: async () => account });
        assert.deepEqual(t, { id: "u1", role: "APPROVER", name: "Ana", designation: "Clerk", mustChangePassword: false, checkedAt: 1_000 });
    });
    it("a disabled or deleted account ends the session", async () => {
        assert.equal(await refreshToken({ ...token }, { now: 60_000, force: false, load: async () => ({ ...account, isActive: false }) }), null);
        assert.equal(await refreshToken({ ...token }, { now: 60_000, force: false, load: async () => null }), null);
    });
    it("a database error keeps the session and retries next time", async () => {
        const t = await refreshToken({ ...token }, { now: 60_000, force: false, load: async () => { throw new Error("db down"); } });
        assert.equal(t?.checkedAt, 0);
        assert.equal(t?.role, "USER");
    });
});
