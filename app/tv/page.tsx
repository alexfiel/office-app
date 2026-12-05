import type { Metadata } from "next"
import { redirect } from "next/navigation"

import { auth } from "@/auth"
import { TvSlideshow } from "@/components/tv/tv-slideshow"
import { loadDashboard } from "@/lib/dashboard-data"

export const metadata: Metadata = {
  title: "Dashboard on TV | Office of the City Treasurer",
}

// Always fresh: the slideshow re-requests this page every 5 minutes.
export const dynamic = "force-dynamic"

export default async function TvPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const d = await loadDashboard()

  return (
    <TvSlideshow
      data={{
        generatedAt: Date.now(),
        year: d.year,
        month: d.month,
        current: d.current,
        previous: d.previous,
        totalYtd: d.totalYtd,
        yoy: d.yoy,
        funds: d.funds,
        statusRows: d.statusRows,
        transferTaxCount: d.transferTaxCount,
        unpaidCount: d.unpaidCount,
        unpaidAmount: d.unpaidAmount,
        byUserRows: d.byUserRows,
        breakdownRows: d.breakdownRows,
        groupNames: d.groupNames,
      }}
    />
  )
}
