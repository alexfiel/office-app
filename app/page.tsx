import { PageShell } from "@/components/page-shell"
import { CollectionsTrend } from "@/components/dashboard/collections-trend"
import { FundBars, type FundShare } from "@/components/dashboard/fund-bars"
import { KpiStrip, Panel } from "@/components/dashboard/kpi-strip"
import { RecentTransferTaxTable, type RecentTransferTax } from "@/components/dashboard/recent-transfer-tax"
import { TransferStatusChart } from "@/components/dashboard/transfer-status-chart"
import { TransferTaxByUser } from "@/components/dashboard/transfer-tax-by-user"
import type { ComputedRow } from "@/lib/transfer-tax-by-user"

import Link from "next/link"
import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { comparableYoy, monthlyTotals, statusByMonth } from "@/lib/dashboard-stats"
import { formatPesoCompact } from "@/lib/format"

const TZ = "Asia/Manila"

function manilaNow() {
  // Wall-clock time in Manila, as a local Date, so month/day math matches the office calendar.
  return new Date(new Date().toLocaleString("en-US", { timeZone: TZ }))
}

function greeting(hour: number) {
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
}

const bucket = (status: string, payment: string): RecentTransferTax["status"] => {
  if (`${status} ${payment}`.toLowerCase().includes("void")) return "voided"
  return payment.toLowerCase() === "paid" ? "paid" : "unpaid"
}

export default async function Home() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const user = {
    name: session.user.name || "User",
    email: session.user.email || "",
    avatar: "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    role: (session.user as any).role || "USER",
  }

  const now = manilaNow()
  const year = now.getFullYear()
  const startOfYear = new Date(year, 0, 1)
  const startOfNextYear = new Date(year + 1, 0, 1)
  const startOfPrevYear = new Date(year - 1, 0, 1)

  const [dailyCollections, prevYearCollections, transferTaxThisYear, recent, computedByUser] = await Promise.all([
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

  const firstName = user.name.split(/\s+/)[0]

  return (
    <PageShell user={user} className="gap-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">
              {greeting(now.getHours())}, {firstName}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Office of the City Treasurer · CY {year}</p>
          </div>

          <KpiStrip
            items={[
              {
                label: "Total collections",
                value: formatPesoCompact(totalYtd),
                note:
                  yoy === null ? (
                    `Not enough ${year - 1} data to compare`
                  ) : (
                    <>
                      <span className={yoy >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                        {yoy >= 0 ? "▲" : "▼"} {Math.abs(yoy).toFixed(1)}%
                      </span>{" "}
                      vs same date {year - 1}
                    </>
                  ),
              },
              {
                label: "This month",
                value: formatPesoCompact(current[month]),
                note: now.toLocaleString("en-US", { month: "long" }),
              },
              {
                label: "Transfer tax computed",
                value: transferTaxThisYear.length.toLocaleString("en-US"),
                note: `${unpaid.length.toLocaleString("en-US")} unpaid`,
              },
              {
                label: "Unpaid transfer tax",
                value: formatPesoCompact(unpaidAmount),
                note: "Amount due, not yet paid",
              },
            ]}
          />

          <div className="grid gap-6 xl:grid-cols-3">
            <Panel
              className="xl:col-span-2"
              title="Collections"
              description={`${year} compared with ${year - 1}`}
            >
              <CollectionsTrend current={current} previous={previous} year={year} lastMonth={month} />
            </Panel>
            <Panel title="By fund" description={`Share of CY ${year} collections`}>
              <FundBars funds={funds} />
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Transfer tax by user" description="Computations per user, by month, quarter or year">
              <TransferTaxByUser rows={byUserRows} />
            </Panel>
            <Panel title="Transfer tax status" description="Computations, last 6 months">
              <TransferStatusChart data={statusRows} />
            </Panel>
          </div>

          <Panel
            title="Recent transfer tax"
            action={
              <Link href="/viewTransferTaxList" className="text-[13px] text-primary hover:underline">
                View all →
              </Link>
            }
          >
            <RecentTransferTaxTable rows={recentRows} />
          </Panel>
        </PageShell>
  )
}
