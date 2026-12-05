import { periodKey, type Granularity } from "./transfer-tax-by-user"

/** One collection group's total in one month (date = first day of the month, ISO). */
export type GroupMonthRow = { date: string; group: string; amount: number }

export type Slice = { group: string; label: string; amount: number; share: number; color: number }
export type Breakdown = { total: number; otcTotal: number; epayTotal: number; otc: Slice[]; epay: Slice[] }

/** Groups named like "RPT - EPAYMENT COLLECTION" are e-payments. */
export function isEpayment(group: string): boolean {
  return /e-?payment/i.test(group)
}

/** "RPT - EPAYMENT COLLECTION" → "RPT"; "CTC - CITY HALL" stays; "Ungrouped" stays. */
export function baseGroup(group: string): string {
  return group
    .replace(/\s*-?\s*e-?payment/i, "")
    .replace(/\s+collection$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
}

const ACRONYMS = new Set(["RPT", "CTC", "IBT", "LCR", "PNP", "SEF", "BT"])

/** Readable label: "GENERAL - EPAYMENT COLLECTION" → "General online", "CEDULA - BARANGAY" → "Cedula - barangay". */
export function groupLabel(group: string): string {
  const words = baseGroup(group).split(" ").map((w) => (ACRONYMS.has(w) ? w : w.toLowerCase()))
  if (words[0] && !ACRONYMS.has(words[0])) words[0] = words[0][0].toUpperCase() + words[0].slice(1)
  return words.join(" ") + (isEpayment(group) ? " online" : "")
}

/**
 * Colour slot (1–7, 0 = grey "other") by the group's base name, so a group keeps
 * its colour in both donuts and whatever the period (colour follows the entity).
 */
const SLOTS: Record<string, number> = {
  GENERAL: 1,
  RPT: 2,
  ECONOMIC: 3,
  "CEDULA - BARANGAY": 4,
  "CTC - CITY HALL": 5,
  WATER: 6,
  MARKET: 7,
}
export function colorSlot(group: string): number {
  return SLOTS[baseGroup(group)] ?? 0
}

function slices(totals: Map<string, number>, groups: string[]): Slice[] {
  const sum = groups.reduce((s, g) => s + (totals.get(g) ?? 0), 0)
  return groups
    .map((g) => {
      const amount = totals.get(g) ?? 0
      return { group: g, label: groupLabel(g), amount, share: sum ? amount / sum : 0, color: colorSlot(g) }
    })
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
}

/**
 * Over-the-counter vs e-payment for one period. `groups` lists every known group so
 * an e-payment channel with no money yet still shows (as zero); OTC groups with no
 * money in the period are left out to keep the donut readable.
 */
export function breakdown(rows: GroupMonthRow[], groups: string[], g: Granularity, key: string): Breakdown {
  const totals = new Map<string, number>()
  for (const r of rows) {
    if (periodKey(new Date(r.date), g) !== key) continue
    totals.set(r.group, (totals.get(r.group) ?? 0) + r.amount)
  }
  const all = [...new Set([...groups, ...totals.keys()])]
  const otcGroups = all.filter((x) => !isEpayment(x) && (totals.get(x) ?? 0) > 0)
  const epayGroups = all.filter(isEpayment)
  const otc = slices(totals, otcGroups)
  const epay = slices(totals, epayGroups)
  const otcTotal = otc.reduce((s, x) => s + x.amount, 0)
  const epayTotal = epay.reduce((s, x) => s + x.amount, 0)
  return { total: otcTotal + epayTotal, otcTotal, epayTotal, otc, epay }
}
