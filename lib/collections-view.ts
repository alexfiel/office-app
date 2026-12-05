import { format } from "date-fns"

export type PeriodFilters = {
  filterType?: string
  date?: string
  startDate?: string
  endDate?: string
  month?: string
  year?: string
  week?: string
  quarter?: string
}

const KEYS = ["filterType", "date", "startDate", "endDate", "month", "year", "week", "quarter"] as const

/** Read the period filter from the URL search params. */
export function filtersFromParams(params: Record<string, string | undefined>): PeriodFilters {
  const out: PeriodFilters = {}
  for (const k of KEYS) if (params[k]) out[k] = params[k]
  return out
}

/** Parse "yyyy-mm-dd" as a local date (new Date("2026-12-05") is UTC and can show the day before). */
function localDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/** Monday..Sunday of an ISO week string like "2026-W49". */
export function isoWeekRange(week: string): [Date, Date] | null {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(week)
  if (!m) return null
  const year = Number(m[1])
  const w = Number(m[2])
  const jan4 = new Date(year, 0, 4)
  const mondayW1 = new Date(year, 0, 4 - ((jan4.getDay() + 6) % 7))
  const start = new Date(mondayW1)
  start.setDate(mondayW1.getDate() + (w - 1) * 7)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  return [start, end]
}

/**
 * The period as printed on reports ("Date: December 5, 2026", "Quarter: Q4 2026"...).
 * Empty when no complete filter is set.
 */
export function reportPeriodLabel(f: PeriodFilters): string {
  switch (f.filterType) {
    case "single":
      return f.date ? `Date: ${format(localDate(f.date), "MMMM d, yyyy")}` : ""
    case "range":
      return f.startDate && f.endDate
        ? `Period: ${format(localDate(f.startDate), "MMM d, yyyy")} to ${format(localDate(f.endDate), "MMM d, yyyy")}`
        : ""
    case "month": {
      if (!f.month) return ""
      const [y, m] = f.month.split("-").map(Number)
      return `Month: ${format(new Date(y, m - 1), "MMMM yyyy")}`
    }
    case "quarter":
      return f.quarter && f.year ? `Quarter: Q${f.quarter} ${f.year}` : ""
    case "year":
      return f.year ? `Year: ${f.year}` : ""
    case "week": {
      const r = f.week ? isoWeekRange(f.week) : null
      return r ? `Week: ${format(r[0], "MMM d, yyyy")} to ${format(r[1], "MMM d, yyyy")}` : ""
    }
    default:
      return ""
  }
}

/** "Date: December 5, 2026" → "December 5, 2026" for on-screen chips. */
export function shortPeriod(label: string): string {
  return label.replace(/^[A-Za-z]+:\s*/, "")
}

type Category = { id: string; name: string; code?: string | null; collectionGroup?: { name?: string | null } | null }

/** Categories grouped by collection group, groups A–Z with "Ungrouped" last, optional text filter. */
export function groupCategories<T extends Category>(categories: T[], query = ""): [string, T[]][] {
  const q = query.trim().toLowerCase()
  const groups = new Map<string, T[]>()
  for (const c of categories) {
    if (q && !`${c.name} ${c.code ?? ""}`.toLowerCase().includes(q)) continue
    const g = c.collectionGroup?.name || "Ungrouped"
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push(c)
  }
  return [...groups.entries()].sort(([a], [b]) => (a === "Ungrouped" ? 1 : b === "Ungrouped" ? -1 : a.localeCompare(b)))
}

/** Sum of totalAmount for the selected rows. */
export function selectedTotal(rows: { id: string; totalAmount: unknown }[], ids: string[]): number {
  const set = new Set(ids)
  return rows.reduce((sum, r) => (set.has(r.id) ? sum + (Number(r.totalAmount) || 0) : sum), 0)
}

/** "BP, CT +3" — short list of category codes for a collection. */
export function itemCodes(items: { collectionCategory?: { code?: string | null; name?: string | null } | null }[] | undefined, max = 3): string {
  const codes = (items ?? []).map((i) => i.collectionCategory?.code || i.collectionCategory?.name).filter(Boolean) as string[]
  if (codes.length <= max) return codes.join(", ")
  return `${codes.slice(0, max).join(", ")} +${codes.length - max}`
}
