import { test } from "node:test"
import assert from "node:assert/strict"
import { comparableYoy, cumulative, monthlyTotals, statusByMonth, yoyToDate } from "./dashboard-stats"

test("monthlyTotals buckets by local month and coerces amounts", () => {
  const m = monthlyTotals([
    { date: new Date(2026, 0, 5), totalAmount: "100.50" },
    { date: new Date(2026, 0, 20), totalAmount: 50 },
    { date: new Date(2026, 2, 1).toISOString(), totalAmount: 10 },
    { date: new Date(2026, 3, 1), totalAmount: null },
  ])
  assert.equal(m.length, 12)
  assert.equal(m[0], 150.5)
  assert.equal(m[2], 10)
  assert.equal(m[3], 0)
})

test("monthlyTotals of nothing is twelve zeros", () => {
  assert.deepEqual(monthlyTotals([]), Array(12).fill(0))
})

test("cumulative running sum", () => {
  assert.deepEqual(cumulative([1, 2, 3]), [1, 3, 6])
  assert.deepEqual(cumulative([]), [])
})

test("yoyToDate compares same point in the year", () => {
  // through March 50%: cur = 10+10+5 = 25, prev = 10+10+10 = 30
  const pct = yoyToDate([10, 10, 10], [10, 10, 20], 2, 0.5)
  assert.ok(pct !== null)
  assert.ok(Math.abs(pct! - ((25 - 30) / 30) * 100) < 1e-9)
})

test("yoyToDate is null without previous-year data", () => {
  assert.equal(yoyToDate([5, 5], Array(12).fill(0), 1, 1), null)
  assert.equal(yoyToDate([], [], 0, 0), null)
})

test("statusByMonth buckets case-insensitively and stops at current month", () => {
  const rows = statusByMonth(
    [
      { dateComputed: new Date(2026, 0, 3).toISOString(), paymentStatus: "PAID", status: "approved" },
      { dateComputed: new Date(2026, 0, 9).toISOString(), paymentStatus: "unpaid", status: "pending approval" },
      { dateComputed: new Date(2026, 1, 9).toISOString(), paymentStatus: "paid", status: "Voided" },
      { dateComputed: new Date(2026, 1, 10).toISOString(), paymentStatus: "voided", status: "approved" },
      { dateComputed: new Date(2025, 1, 9).toISOString(), paymentStatus: "paid", status: "approved" },
    ],
    2026,
    new Date(2026, 2, 15),
  )
  assert.equal(rows.length, 3)
  assert.deepEqual(rows[0], { month: "Jan", paid: 1, unpaid: 1, voided: 0 })
  assert.deepEqual(rows[1], { month: "Feb", paid: 0, unpaid: 0, voided: 2 })
  assert.deepEqual(rows[2], { month: "Mar", paid: 0, unpaid: 0, voided: 0 })
})

test("statusByMonth for a past year shows all twelve months", () => {
  assert.equal(statusByMonth([], 2025, new Date(2026, 2, 15)).length, 12)
})

test("comparableYoy hides the percentage when last year is barely recorded", () => {
  // prev YTD 10 vs cur YTD 400: last year is 2.5% of this year -> not comparable
  assert.equal(comparableYoy([400], [10], 0, 1), null)
  // prev 90 vs cur 100 -> +11.1%
  const pct = comparableYoy([100], [90], 0, 1)
  assert.ok(pct !== null && Math.abs(pct - (10 / 90) * 100) < 1e-9)
  // a real drop is still shown
  assert.ok((comparableYoy([50], [100], 0, 1) ?? 0) < 0)
})
