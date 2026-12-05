import { test } from "node:test"
import assert from "node:assert/strict"
import { canManageSignatories } from "./signatories"

test("admins and approvers can manage signatories", () => {
  assert.equal(canManageSignatories("ADMIN"), true)
  assert.equal(canManageSignatories("APPROVER"), true)
})

test("everyone else cannot", () => {
  for (const role of ["USER", "ISSUER", "LIQUIDATOR", "VALIDATOR", "admin", "", undefined, null]) {
    assert.equal(canManageSignatories(role), false, String(role))
  }
})
