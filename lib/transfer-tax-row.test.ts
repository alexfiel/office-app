import { test } from "node:test"
import assert from "node:assert/strict"
import { isExpired, isMaxInterest, primaryAction, rowPermissions, statusOf, transfereeSummary } from "./transfer-tax-row"

test("statusOf normalises free text", () => {
  assert.equal(statusOf("PAID"), "paid")
  assert.equal(statusOf(" Approved "), "approved")
  assert.equal(statusOf("voided"), "voided")
  assert.equal(statusOf("Pending Approval"), "pending")
  assert.equal(statusOf("pending"), "pending")
  assert.equal(statusOf(null), "pending")
})

test("transfereeSummary shows first name and a count", () => {
  assert.equal(transfereeSummary([{ nt_transferee: "Ana" }]), "Ana")
  assert.equal(transfereeSummary([{ nt_transferee: "Ana" }, { nt_transferee: "Ben" }, { nt_transferee: "Cy" }]), "Ana +2")
  assert.equal(transfereeSummary([{ nt_transferee: "Ana" }, { nt_transferee: "Ana" }]), "Ana")
  assert.equal(transfereeSummary([{ nt_transferee: "" }]), "—")
  assert.equal(transfereeSummary(undefined), "—")
})

test("validity helpers", () => {
  const now = new Date(2026, 5, 1)
  assert.equal(isMaxInterest("2099-01-01"), true)
  assert.equal(isExpired("2099-01-01", now), false)
  assert.equal(isExpired(new Date(2026, 4, 1), now), true)
  assert.equal(isExpired(new Date(2026, 6, 1), now), false)
  assert.equal(isExpired(null, now), false)
})

test("rowPermissions by status", () => {
  assert.deepEqual(rowPermissions("pending"), { recompute: true, edit: true, void: true, delete: true, pay: false })
  assert.deepEqual(rowPermissions("approved"), { recompute: true, edit: true, void: true, delete: true, pay: true })
  assert.deepEqual(rowPermissions("paid"), { recompute: false, edit: false, void: true, delete: false, pay: false })
  assert.deepEqual(rowPermissions("voided"), { recompute: false, edit: false, void: false, delete: false, pay: false })
})

test("primaryAction picks the next step", () => {
  assert.equal(primaryAction("pending"), "review")
  assert.equal(primaryAction("approved"), "pay")
  assert.equal(primaryAction("paid"), "open")
  assert.equal(primaryAction("voided"), "open")
})
