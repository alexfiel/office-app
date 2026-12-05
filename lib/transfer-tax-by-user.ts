import { MONTHS } from "./dashboard-stats"

export type Granularity = "month" | "quarter" | "year"
export type ComputedRow = { date: string; user: string; status: "paid" | "unpaid" | "voided"; amount: number }
export type UserCount = { user: string; total: number; paid: number; unpaid: number; voided: number; amount: number }

const pad = (n: number) => String(n).padStart(2, "0")

/** "2026-05" | "2026-Q2" | "2026" for a local date. */
export function periodKey(date: Date, g: Granularity): string {
  const y = date.getFullYear()
  if (g === "year") return String(y)
  if (g === "quarter") return `${y}-Q${Math.floor(date.getMonth() / 3) + 1}`
  return `${y}-${pad(date.getMonth() + 1)}`
}

export function periodLabel(key: string, g: Granularity): string {
  if (g === "year") return key
  const [y, rest] = key.split("-")
  if (g === "quarter") {
    const q = Number(rest.slice(1))
    return `Q${q} ${y} (${MONTHS[(q - 1) * 3]}–${MONTHS[(q - 1) * 3 + 2]})`
  }
  return `${MONTHS[Number(rest) - 1]} ${y}`
}

/** Periods that have data, plus the current one, newest first. Keys sort lexically by time. */
export function periodsFor(rows: { date: string }[], g: Granularity, now: Date = new Date()): string[] {
  const keys = new Set([periodKey(now, g)])
  for (const r of rows) keys.add(periodKey(new Date(r.date), g))
  return [...keys].sort().reverse()
}

/** Computations per user in one period, most first (ties by name). */
export function countsByUser(rows: ComputedRow[], g: Granularity, key: string): UserCount[] {
  const map = new Map<string, UserCount>()
  for (const r of rows) {
    if (periodKey(new Date(r.date), g) !== key) continue
    const c = map.get(r.user) ?? { user: r.user, total: 0, paid: 0, unpaid: 0, voided: 0, amount: 0 }
    c.total++
    c[r.status]++
    if (r.status !== "voided") c.amount += r.amount
    map.set(r.user, c)
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.user.localeCompare(b.user))
}

/** The current period if it has data, otherwise the newest period that does. */
export function defaultPeriod(rows: { date: string }[], g: Granularity, now: Date = new Date()): string {
  const current = periodKey(now, g)
  const withData = new Set(rows.map((r) => periodKey(new Date(r.date), g)))
  if (withData.has(current) || withData.size === 0) return current
  return periodsFor(rows, g, now).find((k) => withData.has(k)) ?? current
}
