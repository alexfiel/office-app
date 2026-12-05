import { test } from "node:test"
import assert from "node:assert/strict"
import { breadcrumbFor, isActivePath, navForRole } from "./nav"

test("breadcrumb for dashboard", () => {
  assert.deepEqual(breadcrumbFor("/"), { title: "Dashboard" })
})

test("breadcrumb for a grouped page", () => {
  assert.deepEqual(breadcrumbFor("/viewTransferTaxList"), { group: "Transfer Tax", title: "Transactions" })
  assert.deepEqual(breadcrumbFor("/admin/users"), { group: "Admin", title: "Users" })
})

test("breadcrumb for nested routes falls back to nearest known parent", () => {
  assert.deepEqual(breadcrumbFor("/newTransferTax/summary/123"), { group: "Transfer Tax", title: "New computation" })
  assert.deepEqual(breadcrumbFor("/cashier/collections/"), { title: "Collections" })
})

test("breadcrumb for unknown routes is still readable", () => {
  assert.deepEqual(breadcrumbFor("/transfertax/abc/edit"), { group: "Transfer Tax", title: "Transfer tax record" })
  assert.deepEqual(breadcrumbFor("/something-else"), { title: "Something else" })
})

test("non-admins never see the admin group", () => {
  const titles = navForRole("USER").flatMap((g) => g.items.map((i) => i.title))
  assert.ok(!titles.includes("Users"))
  assert.ok(!titles.includes("Signatories"))
  assert.equal(navForRole(undefined).some((g) => g.label === "Admin"), false)
})

test("admins see the admin group", () => {
  const titles = navForRole("ADMIN").flatMap((g) => g.items.map((i) => i.title))
  assert.ok(titles.includes("Users"))
})

test("old transfer tax records sit under Transactions", () => {
  assert.deepEqual(breadcrumbFor("/viewOldTransferTaxList"), { group: "Transfer Tax", title: "Old records" })
  const tx = navForRole("USER").flatMap((g) => g.items).find((i) => i.title === "Transactions")!
  assert.ok(isActivePath("/viewOldTransferTaxList", tx.url, tx.also))
  assert.ok(!isActivePath("/viewPropertyList", tx.url, tx.also))
})

test("approvers see Signatories but not Users", () => {
  const titles = navForRole("APPROVER").flatMap((g) => g.items.map((i) => i.title))
  assert.ok(titles.includes("Signatories"))
  assert.ok(!titles.includes("Users"))
})
