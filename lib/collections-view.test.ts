import { test } from "node:test"
import assert from "node:assert/strict"
import { filtersFromParams, groupCategories, isoWeekRange, itemCodes, reportPeriodLabel, selectedTotal, shortPeriod } from "./collections-view"

test("filtersFromParams keeps quarter and drops empties", () => {
  assert.deepEqual(filtersFromParams({ filterType: "quarter", quarter: "4", year: "2026", date: "" }), { filterType: "quarter", quarter: "4", year: "2026" })
})

test("reportPeriodLabel for each mode", () => {
  assert.equal(reportPeriodLabel({ filterType: "single", date: "2026-12-05" }), "Date: December 5, 2026")
  assert.equal(reportPeriodLabel({ filterType: "range", startDate: "2026-12-01", endDate: "2026-12-05" }), "Period: Dec 1, 2026 to Dec 5, 2026")
  assert.equal(reportPeriodLabel({ filterType: "month", month: "2026-02" }), "Month: February 2026")
  assert.equal(reportPeriodLabel({ filterType: "quarter", quarter: "4", year: "2026" }), "Quarter: Q4 2026")
  assert.equal(reportPeriodLabel({ filterType: "year", year: "2026" }), "Year: 2026")
  assert.equal(reportPeriodLabel({ filterType: "week", week: "2026-W49" }), "Week: Nov 30, 2026 to Dec 6, 2026")
  assert.equal(reportPeriodLabel({ filterType: "single" }), "")
  assert.equal(reportPeriodLabel({}), "")
})

test("isoWeekRange handles week 1 crossing the year", () => {
  const [s, e] = isoWeekRange("2026-W01")!
  assert.equal(s.toDateString(), new Date(2025, 11, 29).toDateString())
  assert.equal(e.toDateString(), new Date(2026, 0, 4).toDateString())
  assert.equal(isoWeekRange("bad"), null)
})

test("shortPeriod strips the prefix", () => {
  assert.equal(shortPeriod("Quarter: Q4 2026"), "Q4 2026")
})

test("groupCategories sorts groups, puts Ungrouped last, filters", () => {
  const cats = [
    { id: "1", name: "Rent", code: "RNT" },
    { id: "2", name: "Business permit", code: "BP", collectionGroup: { name: "Permits" } },
    { id: "3", name: "Cedula", code: "CT", collectionGroup: { name: "Taxes" } },
  ]
  assert.deepEqual(groupCategories(cats).map(([g]) => g), ["Permits", "Taxes", "Ungrouped"])
  assert.deepEqual(groupCategories(cats, "bp").map(([g, c]) => [g, c.map((x) => x.id)]), [["Permits", ["2"]]])
})

test("selectedTotal and itemCodes", () => {
  const rows = [{ id: "a", totalAmount: "10.5" }, { id: "b", totalAmount: 4 }, { id: "c", totalAmount: null }]
  assert.equal(selectedTotal(rows, ["a", "c"]), 10.5)
  const items = ["BP", "CT", "RNT", "MF"].map((code) => ({ collectionCategory: { code } }))
  assert.equal(itemCodes(items.slice(0, 2)), "BP, CT")
  assert.equal(itemCodes(items), "BP, CT, RNT +1")
  assert.equal(itemCodes(undefined), "")
})
