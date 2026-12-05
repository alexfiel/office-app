"use client"

import * as React from "react"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"
import { Cell, Pie, PieChart, Tooltip } from "recharts"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { breakdown, type GroupMonthRow, type Slice } from "@/lib/collections-breakdown"
import { formatPeso, formatPesoCompact } from "@/lib/format"
import { defaultPeriod, periodLabel, periodsFor, type Granularity } from "@/lib/transfer-tax-by-user"
import { cn } from "@/lib/utils"

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
]

const color = (slot: number) => `var(--cat-${slot})`
const pct = (n: number) => `${(n * 100).toFixed(1)}%`

export function CollectionsBreakdown({ rows, groups }: { rows: GroupMonthRow[]; groups: string[] }) {
  const [granularity, setGranularity] = React.useState<Granularity>("year")
  const periods = React.useMemo(() => periodsFor(rows, granularity), [rows, granularity])
  const [period, setPeriod] = React.useState(() => defaultPeriod(rows, "year"))

  const changeGranularity = (g: Granularity) => {
    setGranularity(g)
    setPeriod(defaultPeriod(rows, g))
  }

  const b = React.useMemo(() => breakdown(rows, groups, granularity, period), [rows, groups, granularity, period])
  const idx = periods.indexOf(period)
  const older = periods[idx + 1]
  const newer = idx > 0 ? periods[idx - 1] : undefined
  const epayShare = b.total ? b.epayTotal / b.total : 0

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border p-0.5 text-xs" role="radiogroup" aria-label="Period length">
          {GRANULARITIES.map((g) => (
            <button
              key={g.value}
              type="button"
              role="radio"
              aria-checked={granularity === g.value}
              onClick={() => changeGranularity(g.value)}
              className={cn(
                "rounded px-2.5 py-1 text-muted-foreground transition-colors",
                granularity === g.value && "bg-muted text-foreground",
              )}
            >
              {g.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous period"
            disabled={!older}
            onClick={() => older && setPeriod(older)}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
          >
            <IconChevronLeft className="size-4" />
          </button>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger size="sm" className="min-w-[150px] justify-between text-xs" aria-label="Period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {periods.map((p) => (
                <SelectItem key={p} value={p} className="text-xs">
                  {periodLabel(p, granularity)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <button
            type="button"
            aria-label="Next period"
            disabled={!newer}
            onClick={() => newer && setPeriod(newer)}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
          >
            <IconChevronRight className="size-4" />
          </button>
        </div>
      </div>

      {b.total === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No collections recorded in {periodLabel(period, granularity)}.</p>
      ) : (
        <>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
            <span>
              <span className="text-muted-foreground">Total </span>
              <span className="text-2xl font-semibold tracking-tight tabular-nums">{formatPesoCompact(b.total)}</span>
            </span>
            <span className="text-muted-foreground">
              E-payment <span className="font-medium text-foreground">{pct(epayShare)}</span> · {formatPesoCompact(b.epayTotal)}
            </span>
          </div>
          <div
            className="flex h-2 gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={`Over the counter ${pct(1 - epayShare)}, e-payment ${pct(epayShare)}`}
          >
            <div className="bg-[var(--cat-0)]" style={{ flexGrow: b.otcTotal }} />
            {b.epayTotal > 0 && <div className="min-w-1 bg-[var(--cat-1)]" style={{ flexGrow: b.epayTotal }} />}
          </div>
          <div className="mt-1.5 flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--cat-0)]" />Over the counter</span>
            <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-[var(--cat-1)]" />E-payment</span>
          </div>

          <div className="mt-6 grid gap-8 md:grid-cols-2">
            <Channel title="Over the counter" total={b.otcTotal} slices={b.otc} />
            <Channel title="E-payment" total={b.epayTotal} slices={b.epay} />
          </div>
        </>
      )}
    </div>
  )
}

function Channel({ title, total, slices }: { title: string; total: number; slices: Slice[] }) {
  const [active, setActive] = React.useState<string | null>(null)
  // Stable id: recharts otherwise numbers its clip paths with a global counter that
  // differs between server and browser render (hydration mismatch).
  const chartId = `breakdown-${React.useId().replace(/:/g, "")}`
  const drawn = slices.filter((s) => s.amount > 0)
  const focus = drawn.find((s) => s.group === active)

  return (
    <section className="min-w-0" aria-label={title}>
      <h3 className="mb-3 text-[13px] font-medium">
        {title} <span className="font-normal text-muted-foreground">· {formatPesoCompact(total)}</span>
      </h3>
      <div className="relative mx-auto size-[180px]">
        {drawn.length === 0 ? (
          <div className="grid size-full place-items-center rounded-full border-[18px] border-muted text-xs text-muted-foreground">
            None
          </div>
        ) : (
          <PieChart id={chartId} width={180} height={180} accessibilityLayer>
            <Pie
              data={drawn}
              dataKey="amount"
              nameKey="label"
              innerRadius={60}
              outerRadius={86}
              paddingAngle={drawn.length > 1 ? 1 : 0}
              stroke="var(--card)"
              strokeWidth={2}
              startAngle={90}
              endAngle={-270}
              isAnimationActive={false}
              onMouseEnter={(_, i) => setActive(drawn[i]?.group ?? null)}
              onMouseLeave={() => setActive(null)}
            >
              {drawn.map((s) => (
                <Cell
                  key={s.group}
                  fill={color(s.color)}
                  opacity={active && active !== s.group ? 0.35 : 1}
                />
              ))}
            </Pie>
            <Tooltip content={() => null} />
          </PieChart>
        )}
        {drawn.length > 0 && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center" aria-live="polite">
            <div>
              <div className="text-lg font-semibold tabular-nums">{focus ? pct(focus.share) : formatPesoCompact(total)}</div>
              <div className="max-w-[96px] truncate text-[11px] text-muted-foreground">{focus ? focus.label : "Total"}</div>
            </div>
          </div>
        )}
      </div>
      <ul className="mt-4 text-[13px]">
        {slices.map((s) => (
          <li
            key={s.group}
            onMouseEnter={() => s.amount > 0 && setActive(s.group)}
            onMouseLeave={() => setActive(null)}
            title={s.amount > 0 ? `${s.label}: ${formatPeso(s.amount)}` : undefined}
            className={cn(
              "grid grid-cols-[10px_minmax(0,1fr)_auto_3.5rem] items-center gap-2 border-t py-1.5 transition-colors",
              active === s.group && "bg-muted/60",
            )}
          >
            <span className="size-2.5 rounded-sm" style={{ background: color(s.color) }} />
            <span className={cn("truncate", s.amount === 0 && "text-muted-foreground")}>{s.label}</span>
            <span className="text-right tabular-nums">{s.amount > 0 ? formatPesoCompact(s.amount) : "—"}</span>
            <span className="text-right tabular-nums text-muted-foreground">{s.amount > 0 ? pct(s.share) : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
