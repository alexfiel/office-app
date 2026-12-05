import Link from "next/link"
import { redirect } from "next/navigation"
import { IconDeviceTv } from "@tabler/icons-react"

import { auth } from "@/auth"
import { CollectionsBreakdown } from "@/components/dashboard/collections-breakdown"
import { CollectionsTrend } from "@/components/dashboard/collections-trend"
import { FundBars } from "@/components/dashboard/fund-bars"
import { KpiStrip, Panel } from "@/components/dashboard/kpi-strip"
import { RecentTransferTaxTable } from "@/components/dashboard/recent-transfer-tax"
import { TransferStatusChart } from "@/components/dashboard/transfer-status-chart"
import { TransferTaxByUser } from "@/components/dashboard/transfer-tax-by-user"
import { PageShell } from "@/components/page-shell"
import { loadDashboard } from "@/lib/dashboard-data"
import { formatPesoCompact } from "@/lib/format"

function greeting(hour: number) {
  if (hour < 12) return "Good morning"
  if (hour < 18) return "Good afternoon"
  return "Good evening"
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

  const {
    now,
    year,
    month,
    current,
    previous,
    totalYtd,
    yoy,
    funds,
    statusRows,
    transferTaxCount,
    unpaidCount,
    unpaidAmount,
    recentRows,
    byUserRows,
    breakdownRows,
    groupNames,
  } = await loadDashboard()

  const firstName = user.name.split(/\s+/)[0]

  return (
    <PageShell user={user} className="gap-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">
                {greeting(now.getHours())}, {firstName}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Office of the City Treasurer · CY {year}</p>
            </div>
            <Link
              href="/tv"
              target="_blank"
              className="inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <IconDeviceTv className="size-4" />
              Show on TV
            </Link>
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
                value: transferTaxCount.toLocaleString("en-US"),
                note: `${unpaidCount.toLocaleString("en-US")} unpaid`,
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

          <Panel title="Collections breakdown" description="By collection group, with e-payments shown separately">
            <CollectionsBreakdown rows={breakdownRows} groups={groupNames} />
          </Panel>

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
