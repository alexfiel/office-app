import type { FundShare } from "@/components/dashboard/fund-bars"
import type { RecentTransferTax } from "@/components/dashboard/recent-transfer-tax"
import type { GroupMonthRow } from "@/lib/collections-breakdown"
import { comparableYoy, monthlyTotals, statusByMonth } from "@/lib/dashboard-stats"
import { prisma } from "@/lib/prisma"
import type { ComputedRow } from "@/lib/transfer-tax-by-user"

const TZ = "Asia/Manila"

/** Wall-clock time in Manila, as a local Date, so month/day math matches the office calendar. */
export function manilaNow() {
  return new Date(new Date().toLocaleString("en-US", { timeZone: TZ }))
}

const bucket = (status: string, payment: string): RecentTransferTax["status"] => {
  if (`${status} ${payment}`.toLowerCase().includes("void")) return "voided"
  return payment.toLowerCase() === "paid" ? "paid" : "unpaid"
}

/** Everything the dashboard (and the TV slideshow) shows, computed on the server. */
export async function loadDashboard() {
  const now = manilaNow()
  const year = now.getFullYear()
  const startOfYear = new Date(year, 0, 1)
  const startOfNextYear = new Date(year + 1, 0, 1)
  const startOfPrevYear = new Date(year - 1, 0, 1)

  const [dailyCollections, prevYearCollections, transferTaxThisYear, recent, computedByUser, collectionItems, collectionGroups] = await Promise.all([
    prisma.dailyConsolidatedCollection.findMany({
      where: { date: { gte: startOfYear, lt: startOfNextYear } },
      select: {
        date: true,
        totalAmount: true,
        collections: {
          select: {
            collectionItems: {
              select: { amount: true, collectionCategory: { select: { fundType: { select: { code: true, name: true } } } } },
            },
          },
        },
      },
    }),
    prisma.dailyConsolidatedCollection.findMany({
      where: { date: { gte: startOfPrevYear, lt: startOfYear } },
      select: { date: true, totalAmount: true },
    }),
    prisma.newTransferTax.findMany({
      where: { t_DateCompute: { gte: startOfYear, lt: startOfNextYear } },
      select: { t_DateCompute: true, t_status: true, t_paymentStatus: true, t_TotalAmountDue: true },
    }),
    prisma.newTransferTax.findMany({
      take: 5,
      orderBy: { t_DateCompute: "desc" },
      select: {
        id: true,
        t_controlNumber: true,
        t_NotarialId: true,
        t_status: true,
        t_paymentStatus: true,
        t_TotalAmountDue: true,
        t_transfertaxdetails: { select: { nt_transferee: true, nt_transactiontype: true } },
      },
    }),
    prisma.newTransferTax.findMany({
      where: { t_DateCompute: { gte: new Date(year - 2, 0, 1), lt: startOfNextYear } },
      select: {
        t_DateCompute: true,
        t_status: true,
        t_paymentStatus: true,
        t_TotalAmountDue: true,
        user: { select: { name: true, email: true } },
      },
    }),
    // Every recorded collection (consolidated or not), by its collection date.
    prisma.collectionItem.findMany({
      where: { collection: { date: { gte: new Date(year - 2, 0, 1), lt: startOfNextYear } } },
      select: {
        amount: true,
        collection: { select: { date: true } },
        collectionCategory: { select: { collectionGroup: { select: { name: true } } } },
      },
    }),
    prisma.collectionGroup.findMany({ select: { name: true } }),
  ])

  // Collections
  const current = monthlyTotals(dailyCollections)
  const previous = monthlyTotals(prevYearCollections)
  const month = now.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const totalYtd = current.reduce((s, v) => s + v, 0)
  const yoy = comparableYoy(current, previous, month, now.getDate() / daysInMonth)

  const fundMap = new Map<string, FundShare>()
  for (const daily of dailyCollections) {
    for (const col of daily.collections ?? []) {
      for (const item of col.collectionItems ?? []) {
        const ft = item.collectionCategory?.fundType
        const code = ft?.code || "OTHER"
        const entry = fundMap.get(code) ?? { code, name: ft?.name || "Other", amount: 0 }
        entry.amount += Number(item.amount || 0)
        fundMap.set(code, entry)
      }
    }
  }
  const funds = [...fundMap.values()].filter((f) => f.amount > 0).sort((a, b) => b.amount - a.amount)

  // Transfer tax
  const statusRows = statusByMonth(
    transferTaxThisYear.map((t) => ({
      dateComputed: t.t_DateCompute.toISOString(),
      status: t.t_status,
      paymentStatus: t.t_paymentStatus,
    })),
    year,
    now,
  )
  const unpaid = transferTaxThisYear.filter((t) => bucket(t.t_status, t.t_paymentStatus) === "unpaid")
  const unpaidAmount = unpaid.reduce((s, t) => s + Number(t.t_TotalAmountDue || 0), 0)

  const recentRows: RecentTransferTax[] = recent.map((t) => {
    const names = [...new Set(t.t_transfertaxdetails.map((d) => d.nt_transferee?.trim()).filter(Boolean))]
    return {
      id: t.id,
      controlNo: t.t_controlNumber,
      transferee: names.length > 1 ? `${names[0]} (+${names.length - 1})` : names[0] || "—",
      type: t.t_transfertaxdetails[0]?.nt_transactiontype || "—",
      status: bucket(t.t_status, t.t_paymentStatus),
      amountDue: Number(t.t_TotalAmountDue || 0),
      href: t.t_NotarialId ? `/newTransferTax/summary/${t.t_NotarialId}` : null,
    }
  })

  const byUserRows: ComputedRow[] = computedByUser.map((t) => ({
    date: t.t_DateCompute.toISOString(),
    user: t.user?.name || t.user?.email || "Unknown user",
    status: bucket(t.t_status, t.t_paymentStatus),
    amount: Number(t.t_TotalAmountDue || 0),
  }))

  // Collections breakdown: one row per group per month. Dated mid-month so the
  // month can't shift when the browser is in another time zone than the server.
  const groupMonth = new Map<string, GroupMonthRow>()
  for (const item of collectionItems) {
    const d = new Date(item.collection.date.toLocaleString("en-US", { timeZone: TZ }))
    const group = item.collectionCategory?.collectionGroup?.name || "Ungrouped"
    const key = `${d.getFullYear()}-${d.getMonth()}|${group}`
    const row = groupMonth.get(key) ?? { date: new Date(d.getFullYear(), d.getMonth(), 15, 12).toISOString(), group, amount: 0 }
    row.amount += Number(item.amount || 0)
    groupMonth.set(key, row)
  }
  const breakdownRows = [...groupMonth.values()]
  const groupNames = collectionGroups.map((g) => g.name)


  return {
    now,
    year,
    month,
    current,
    previous,
    totalYtd,
    yoy,
    funds,
    statusRows,
    transferTaxCount: transferTaxThisYear.length,
    unpaidCount: unpaid.length,
    unpaidAmount,
    recentRows,
    byUserRows,
    breakdownRows,
    groupNames,
  }
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>
