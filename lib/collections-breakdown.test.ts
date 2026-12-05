import { test } from "node:test"
import assert from "node:assert/strict"
import { baseGroup, breakdown, colorSlot, groupLabel, isEpayment, type GroupMonthRow } from "./collections-breakdown"

const m = (y: number, mo: number) => new Date(y, mo, 1).toISOString()

test("e-payment detection and labels", () => {
  assert.equal(isEpayment("RPT - EPAYMENT COLLECTION"), true)
  assert.equal(isEpayment("RPT COLLECTION"), false)
  assert.equal(baseGroup("GENERAL - EPAYMENT COLLECTION"), "GENERAL")
  assert.equal(groupLabel("GENERAL - EPAYMENT COLLECTION"), "General online")
  assert.equal(groupLabel("RPT COLLECTION"), "RPT")
  assert.equal(groupLabel("CTC - CITY HALL"), "CTC - city hall")
  assert.equal(groupLabel("CEDULA - BARANGAY"), "Cedula - barangay")
  assert.equal(groupLabel("Ungrouped"), "Ungrouped")
})

test("a group keeps its colour across channels", () => {
  assert.equal(colorSlot("RPT COLLECTION"), colorSlot("RPT - EPAYMENT COLLECTION"))
  assert.equal(colorSlot("GENERAL COLLECTION"), 1)
  assert.equal(colorSlot("Something new"), 0)
})

const groups = ["GENERAL COLLECTION", "RPT COLLECTION", "WATER COLLECTION", "GENERAL - EPAYMENT COLLECTION", "MARKET - EPAYMENT COLLECTION"]
const rows: GroupMonthRow[] = [
  { date: m(2026, 0), group: "GENERAL COLLECTION", amount: 300 },
  { date: m(2026, 1), group: "RPT COLLECTION", amount: 100 },
  { date: m(2026, 1), group: "GENERAL - EPAYMENT COLLECTION", amount: 100 },
  { date: m(2026, 4), group: "GENERAL COLLECTION", amount: 50 },
]

test("breakdown splits channels for a quarter", () => {
  const b = breakdown(rows, groups, "quarter", "2026-Q1")
  assert.equal(b.total, 500)
  assert.equal(b.otcTotal, 400)
  assert.equal(b.epayTotal, 100)
  assert.deepEqual(b.otc.map((s) => [s.label, s.amount, s.share]), [["General", 300, 0.75], ["RPT", 100, 0.25]])
  // e-payment groups always listed, zero ones last
  assert.deepEqual(b.epay.map((s) => [s.label, s.amount]), [["General online", 100], ["Market online", 0]])
})

test("breakdown for an empty period", () => {
  const b = breakdown(rows, groups, "month", "2026-03")
  assert.equal(b.total, 0)
  assert.equal(b.otc.length, 0)
  assert.equal(b.epay.every((s) => s.amount === 0 && s.share === 0), true)
})

test("year rolls up every month", () => {
  assert.equal(breakdown(rows, groups, "year", "2026").total, 550)
})
