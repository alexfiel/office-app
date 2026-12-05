export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const

type DatedAmount = { date: string | Date; totalAmount: unknown }

/** Sum of totalAmount per calendar month (12 entries, local time). */
export function monthlyTotals(records: DatedAmount[]): number[] {
  const out = Array(12).fill(0) as number[]
  for (const r of records) {
    const d = new Date(r.date)
    if (Number.isNaN(d.getTime())) continue
    const amt = Number(r.totalAmount ?? 0)
    if (Number.isFinite(amt)) out[d.getMonth()] += amt
  }
  return out
}

export function cumulative(values: number[]): number[] {
  let run = 0
  return values.map((v) => (run += v))
}

/**
 * Percent change of year-to-date totals at the same point in the year:
 * full months before `monthIndex`, plus `dayFraction` (0..1) of month `monthIndex`.
 * Null when the previous year has nothing to compare against.
 */
export function yoyToDate(cur: number[], prev: number[], monthIndex: number, dayFraction: number): number | null {
  const upTo = (a: number[]) =>
    a.slice(0, monthIndex).reduce((s, v) => s + (v || 0), 0) + (a[monthIndex] || 0) * dayFraction
  const p = upTo(prev)
  if (!p) return null
  return ((upTo(cur) - p) / p) * 100
}

/**
 * Like yoyToDate, but null when last year's to-date total is under `minRatio` of this year's —
 * i.e. last year is barely recorded in the system, so a percentage would mislead.
 */
export function comparableYoy(
  cur: number[],
  prev: number[],
  monthIndex: number,
  dayFraction: number,
  minRatio = 0.25,
): number | null {
  const pct = yoyToDate(cur, prev, monthIndex, dayFraction)
  if (pct === null) return null
  return 100 / (pct + 100) < minRatio ? null : pct
}

export type StatusRow = { month: string; paid: number; unpaid: number; voided: number }

/** Transfer tax computations per month of `year`, bucketed as voided / paid / unpaid. */
export function statusByMonth(
  rows: { dateComputed: string; paymentStatus: string; status: string }[],
  year: number,
  now: Date = new Date(),
): StatusRow[] {
  const last = year === now.getFullYear() ? now.getMonth() : 11
  const out: StatusRow[] = MONTHS.slice(0, last + 1).map((month) => ({ month, paid: 0, unpaid: 0, voided: 0 }))
  for (const r of rows) {
    const d = new Date(r.dateComputed)
    if (d.getFullYear() !== year || d.getMonth() > last) continue
    const bucket = out[d.getMonth()]
    if (`${r.status} ${r.paymentStatus}`.toLowerCase().includes("void")) bucket.voided++
    else if ((r.paymentStatus || "").toLowerCase() === "paid") bucket.paid++
    else bucket.unpaid++
  }
  return out
}
