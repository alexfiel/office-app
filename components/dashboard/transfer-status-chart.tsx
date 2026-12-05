"use client"

import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import type { StatusRow } from "@/lib/dashboard-stats"

const config = {
  paid: { label: "Paid", color: "var(--chart-3)" },
  unpaid: { label: "Unpaid", color: "var(--chart-4)" },
  voided: { label: "Voided", color: "var(--chart-5)" },
} satisfies ChartConfig

export function TransferStatusChart({ data }: { data: StatusRow[] }) {
  const recent = data.slice(-6)
  if (!recent.some((r) => r.paid + r.unpaid + r.voided > 0)) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No computations yet this year.</p>
  }
  return (
    <ChartContainer config={config} className="aspect-auto h-[240px] w-full">
      <BarChart data={recent} margin={{ left: 0, right: 0, top: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="paid" stackId="s" fill="var(--color-paid)" stroke="var(--card)" strokeWidth={1} maxBarSize={28} />
        <Bar dataKey="unpaid" stackId="s" fill="var(--color-unpaid)" stroke="var(--card)" strokeWidth={1} maxBarSize={28} />
        <Bar dataKey="voided" stackId="s" fill="var(--color-voided)" stroke="var(--card)" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ChartContainer>
  )
}
