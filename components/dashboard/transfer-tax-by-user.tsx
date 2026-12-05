"use client"

import * as React from "react"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { formatPeso } from "@/lib/format"
import {
  countsByUser,
  defaultPeriod,
  periodLabel,
  periodsFor,
  type ComputedRow,
  type Granularity,
} from "@/lib/transfer-tax-by-user"
import { cn } from "@/lib/utils"

const GRANULARITIES: { value: Granularity; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
]

export function TransferTaxByUser({ rows }: { rows: ComputedRow[] }) {
  const [granularity, setGranularity] = React.useState<Granularity>("month")
  const periods = React.useMemo(() => periodsFor(rows, granularity), [rows, granularity])
  const [period, setPeriod] = React.useState(() => defaultPeriod(rows, "month"))

  // Keep the selected period valid when switching granularity.
  const changeGranularity = (g: Granularity) => {
    setGranularity(g)
    setPeriod(defaultPeriod(rows, g))
  }

  const data = React.useMemo(() => countsByUser(rows, granularity, period), [rows, granularity, period])
  const total = data.reduce((s, r) => s + r.total, 0)
  const max = Math.max(1, ...data.map((r) => r.total))
  const idx = periods.indexOf(period)
  const older = periods[idx + 1]
  const newer = idx > 0 ? periods[idx - 1] : undefined

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border p-0.5 text-xs">
          {GRANULARITIES.map((g) => (
            <button
              key={g.value}
              type="button"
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
            <SelectTrigger size="sm" className="min-w-[150px] justify-between text-xs">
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

      <div className="mb-4 flex items-baseline gap-2">
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{total}</span>
        <span className="text-[13px] text-muted-foreground">
          computed in {periodLabel(period, granularity)} · {data.length} {data.length === 1 ? "user" : "users"}
        </span>
      </div>

      {data.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No transfer tax computed in this period.</p>
      ) : (
        <ul className="space-y-3">
          {data.map((r) => (
            <li key={r.user}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="cursor-default rounded-md px-1 py-1 transition-colors hover:bg-muted/60">
                    <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="truncate">{r.user}</span>
                      <span className="shrink-0 font-medium tabular-nums">{r.total}</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted">
                      <div className="h-2 rounded-full bg-primary transition-[width] duration-300" style={{ width: `${(r.total / max) * 100}%` }} />
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top" align="end" className="text-xs">
                  <div className="font-medium">{r.user}</div>
                  <div>
                    {r.paid} paid · {r.unpaid} unpaid · {r.voided} voided
                  </div>
                  <div>Amount due: {formatPeso(r.amount)}</div>
                </TooltipContent>
              </Tooltip>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
