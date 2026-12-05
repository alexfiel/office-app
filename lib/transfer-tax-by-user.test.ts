import { test } from "node:test"
import assert from "node:assert/strict"
import { countsByUser, defaultPeriod, periodKey, periodLabel, periodsFor, type ComputedRow } from "./transfer-tax-by-user"

const d = (y: number, m: number, day = 10) => new Date(y, m, day).toISOString()
const rows: ComputedRow[] = [
  { date: d(2026, 0), user: "Ana", status: "paid", amount: 100 },
  { date: d(2026, 0, 20), user: "Ana", status: "unpaid", amount: 50 },
  { date: d(2026, 1), user: "Ben", status: "voided", amount: 0 },
  { date: d(2026, 4), user: "Ben", status: "paid", amount: 30 },
  { date: d(2025, 11), user: "Ana", status: "paid", amount: 10 },
]

test("periodKey per granularity", () => {
  assert.equal(periodKey(new Date(2026, 4, 3), "month"), "2026-05")
  assert.equal(periodKey(new Date(2026, 4, 3), "quarter"), "2026-Q2")
  assert.equal(periodKey(new Date(2026, 4, 3), "year"), "2026")
})

test("periodLabel is readable", () => {
  assert.equal(periodLabel("2026-05", "month"), "May 2026")
  assert.equal(periodLabel("2026-Q2", "quarter"), "Q2 2026 (Apr–Jun)")
  assert.equal(periodLabel("2026", "year"), "2026")
})

test("periodsFor lists periods with data, newest first, and always includes the current one", () => {
  const now = new Date(2026, 6, 1)
  assert.deepEqual(periodsFor(rows, "month", now), ["2026-07", "2026-05", "2026-02", "2026-01", "2025-12"])
  assert.deepEqual(periodsFor(rows, "quarter", now), ["2026-Q3", "2026-Q2", "2026-Q1", "2025-Q4"])
  assert.deepEqual(periodsFor(rows, "year", now), ["2026", "2025"])
  assert.deepEqual(periodsFor([], "year", now), ["2026"])
})

test("countsByUser counts every computation, ranks by count, keeps the breakdown", () => {
  const q1 = countsByUser(rows, "quarter", "2026-Q1")
  assert.deepEqual(q1, [
    { user: "Ana", total: 2, paid: 1, unpaid: 1, voided: 0, amount: 150 },
    { user: "Ben", total: 1, paid: 0, unpaid: 0, voided: 1, amount: 0 },
  ])
  const y = countsByUser(rows, "year", "2026")
  assert.equal(y.find((r) => r.user === "Ben")!.total, 2)
  assert.deepEqual(countsByUser(rows, "month", "2026-03"), [])
})

test("countsByUser breaks ties alphabetically", () => {
  const r = countsByUser(
    [
      { date: d(2026, 0), user: "Zed", status: "paid", amount: 1 },
      { date: d(2026, 0), user: "Amy", status: "paid", amount: 1 },
    ],
    "month",
    "2026-01",
  )
  assert.deepEqual(r.map((x) => x.user), ["Amy", "Zed"])
})

test("defaultPeriod prefers the current period, else the newest one with data", () => {
  assert.equal(defaultPeriod(rows, "month", new Date(2026, 4, 20)), "2026-05")
  assert.equal(defaultPeriod(rows, "month", new Date(2026, 11, 1)), "2026-05")
  assert.equal(defaultPeriod(rows, "year", new Date(2026, 11, 1)), "2026")
  assert.equal(defaultPeriod([], "quarter", new Date(2026, 11, 1)), "2026-Q4")
})
