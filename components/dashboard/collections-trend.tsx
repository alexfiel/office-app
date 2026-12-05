"use client"

import * as React from "react"
import { Area, CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts"

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"
import { cumulative, MONTHS } from "@/lib/dashboard-stats"
import { formatPeso, formatPesoCompact } from "@/lib/format"
import { cn } from "@/lib/utils"

type Mode = "ytd" | "monthly"

export function CollectionsTrend({
  current,
  previous,
  year,
  lastMonth,
}: {
  current: number[]
  previous: number[]
  year: number
  /** last month index with data for `year` (current month for this year) */
  lastMonth: number
}) {
  const [mode, setMode] = React.useState<Mode>("ytd")

  const config = {
    current: { label: String(year), color: "var(--chart-1)" },
    previous: { label: String(year - 1), color: "var(--chart-2)" },
  } satisfies ChartConfig

  const data = React.useMemo(() => {
    const c = mode === "ytd" ? cumulative(current) : current
    const p = mode === "ytd" ? cumulative(previous) : previous
    return MONTHS.map((m, i) => {
      const cur = i <= lastMonth ? c[i] : null
      return { month: m, current: cur, currentFill: cur, previous: p[i] }
    })
  }, [mode, current, previous, lastMonth])

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 rounded bg-[var(--chart-1)]" />{year}</span>
          <span className="flex items-center gap-1.5"><i className="h-0.5 w-3 rounded bg-[var(--chart-2)]" />{year - 1}</span>
        </div>
        <div className="inline-flex rounded-md border p-0.5 text-xs">
          {(["ytd", "monthly"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded px-2.5 py-1 text-muted-foreground transition-colors",
                mode === m && "bg-muted text-foreground",
              )}
            >
              {m === "ytd" ? "Year to date" : "Monthly"}
            </button>
          ))}
        </div>
      </div>
      <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
        <ComposedChart data={data} margin={{ left: 4, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} strokeDasharray="0" stroke="var(--border)" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis
            width={56}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v) => formatPesoCompact(Number(v))}
          />
          <ChartTooltip
            cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
            content={
              <ChartTooltipContent
                indicator="line"
                formatter={(value, name) => (
                  <div className="flex w-full justify-between gap-4">
                    <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                    <span className="font-medium tabular-nums">{formatPeso(Number(value))}</span>
                  </div>
                )}
              />
            }
          />
          {mode === "ytd" && (
            <Area dataKey="currentFill" type="monotone" fill="var(--color-current)" fillOpacity={0.08} stroke="none" activeDot={false} tooltipType="none" legendType="none" />
          )}
          <Line dataKey="previous" type="monotone" stroke="var(--color-previous)" strokeWidth={2} dot={false} />
          <Line dataKey="current" type="monotone" stroke="var(--color-current)" strokeWidth={2} dot={false} connectNulls={false} />
        </ComposedChart>
      </ChartContainer>
    </div>
  )
}
