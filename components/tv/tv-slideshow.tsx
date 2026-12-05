"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { IconPlayerPause } from "@tabler/icons-react"
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts"

import type { FundShare } from "@/components/dashboard/fund-bars"
import { breakdown, type GroupMonthRow, type Slice } from "@/lib/collections-breakdown"
import { MONTHS, type StatusRow } from "@/lib/dashboard-stats"
import { formatPesoCompact } from "@/lib/format"
import { countsByUser, defaultPeriod, periodLabel, type ComputedRow } from "@/lib/transfer-tax-by-user"
import { fitScale, topWithRest, updatedLabel, wrapIndex } from "@/lib/tv-slides"
import { cn } from "@/lib/utils"

export type TvData = {
  generatedAt: number
  year: number
  month: number
  current: number[]
  previous: number[]
  totalYtd: number
  yoy: number | null
  funds: FundShare[]
  statusRows: StatusRow[]
  transferTaxCount: number
  unpaidCount: number
  unpaidAmount: number
  byUserRows: ComputedRow[]
  breakdownRows: GroupMonthRow[]
  groupNames: string[]
}

const STAGE_W = 1280
const STAGE_H = 720
const SLIDE_MS = 15_000
const REFRESH_MS = 5 * 60_000
const CURSOR_IDLE_MS = 3_000
const TZ = "Asia/Manila"

const pct = (n: number) => `${(n * 100).toFixed(1)}%`

export function TvSlideshow({ data }: { data: TvData }) {
  const router = useRouter()
  const [index, setIndex] = React.useState(0)
  const [paused, setPaused] = React.useState(false)
  const [scale, setScale] = React.useState(1)
  const [now, setNow] = React.useState<number | null>(null)
  const [cursorHidden, setCursorHidden] = React.useState(false)

  const yearBreakdown = React.useMemo(
    () => breakdown(data.breakdownRows, data.groupNames, "year", String(data.year)),
    [data.breakdownRows, data.groupNames, data.year],
  )

  const slides = React.useMemo(
    () => [
      { title: "Collections at a glance", render: () => <GlanceSlide data={data} epayShare={yearBreakdown.total ? yearBreakdown.epayTotal / yearBreakdown.total : 0} /> },
      { title: "Collections by month", subtitle: `${data.year} compared with ${data.year - 1}`, render: () => <TrendSlide data={data} /> },
      { title: "Collections by fund", subtitle: `Share of CY ${data.year}`, render: () => <FundSlide funds={data.funds} /> },
      { title: "Collections breakdown", subtitle: `CY ${data.year}, e-payments shown separately`, render: () => <BreakdownSlide b={yearBreakdown} /> },
      { title: "Transfer tax computed by user", render: () => <ByUserSlide rows={data.byUserRows} /> },
      { title: "Transfer tax status", subtitle: "Computations, last 6 months", render: () => <StatusSlide rows={data.statusRows} /> },
    ],
    [data, yearBreakdown],
  )

  // Fit the 16:9 stage to whatever resolution the TV browser reports.
  React.useEffect(() => {
    const fit = () => setScale(fitScale(window.innerWidth, window.innerHeight, STAGE_W, STAGE_H))
    fit()
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])

  // Clock (client only, so server and browser HTML match).
  React.useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(t)
  }, [])

  // Auto-advance; restarts whenever the slide changes so a manual step gets a full 15 s.
  React.useEffect(() => {
    if (paused) return
    const t = setTimeout(() => setIndex((i) => wrapIndex(i, 1, slides.length)), SLIDE_MS)
    return () => clearTimeout(t)
  }, [index, paused, slides.length])

  // Fresh figures every 5 minutes without reloading; on a failed fetch the last figures stay.
  React.useEffect(() => {
    const t = setInterval(() => router.refresh(), REFRESH_MS)
    return () => clearInterval(t)
  }, [router])

  // TV remote: left/right change slides, OK/Enter/space pauses.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") setIndex((i) => wrapIndex(i, 1, slides.length))
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") setIndex((i) => wrapIndex(i, -1, slides.length))
      else if (e.key === "Enter" || e.key === " " || e.key === "MediaPlayPause") setPaused((p) => !p)
      else return
      e.preventDefault()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [slides.length])

  // Hide the pointer when it isn't moving.
  React.useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => {
      setCursorHidden(false)
      clearTimeout(t)
      t = setTimeout(() => setCursorHidden(true), CURSOR_IDLE_MS)
    }
    wake()
    window.addEventListener("mousemove", wake)
    return () => {
      clearTimeout(t)
      window.removeEventListener("mousemove", wake)
    }
  }, [])

  const slide = slides[index]

  return (
    <div
      className={cn("dark fixed inset-0 overflow-hidden bg-background text-foreground", cursorHidden && "cursor-none")}
      onClick={() => setIndex((i) => wrapIndex(i, 1, slides.length))}
    >
      <div
        className="absolute left-1/2 top-1/2 flex flex-col px-12 pb-8 pt-9 tabular-nums"
        style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/cto_logo.png" alt="" className="size-10 object-contain" />
            <div>
              <div className="text-lg font-semibold">Office of the City Treasurer</div>
              <div className="text-sm text-muted-foreground">Tagbilaran City · CY {data.year}</div>
            </div>
          </div>
          <div className="text-right" suppressHydrationWarning>
            <div className="text-2xl font-semibold">
              {now ? new Date(now).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }) : " "}
            </div>
            <div className="text-sm text-muted-foreground">
              {now
                ? `${new Date(now).toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" })} · ${updatedLabel(now - data.generatedAt)}`
                : " "}
            </div>
          </div>
        </header>

        <main key={index} className="mt-8 flex min-h-0 flex-1 flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
          <h1 className="text-[34px] font-semibold leading-tight tracking-tight">{slide.title}</h1>
          {slide.subtitle && <p className="mt-1 text-lg text-muted-foreground">{slide.subtitle}</p>}
          <div className="mt-6 min-h-0 flex-1">{slide.render()}</div>
        </main>

        <footer className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-2" aria-hidden>
            {slides.map((s, i) => (
              <span
                key={s.title}
                className={cn("h-2 rounded-full bg-muted transition-all", i === index ? "w-8 bg-foreground" : "w-2")}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            {paused && <IconPlayerPause className="size-4" />}
            {index + 1} of {slides.length}
            {paused ? " · paused" : ""}
          </div>
        </footer>
      </div>
    </div>
  )
}

/* ---------- Slides (laid out for the 1280×720 stage; content area ≈ 1184×470) ---------- */

function Tile({ label, value, note, className }: { label: string; value: string; note?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col justify-center rounded-2xl bg-card px-7 py-5", className)}>
      <div className="text-lg text-muted-foreground">{label}</div>
      <div className="mt-1 text-[44px] font-semibold leading-none tracking-tight">{value}</div>
      {note && <div className="mt-2 text-base text-muted-foreground">{note}</div>}
    </div>
  )
}

function GlanceSlide({ data, epayShare }: { data: TvData; epayShare: number }) {
  return (
    <div className="grid h-full grid-cols-[1.35fr_1fr_1fr] gap-5">
      <div className="flex flex-col justify-center rounded-2xl bg-card px-9">
        <div className="text-xl text-muted-foreground">Total collections, CY {data.year}</div>
        <div className="mt-2 text-[88px] font-semibold leading-none tracking-tight">{formatPesoCompact(data.totalYtd)}</div>
        <div className="mt-4 text-xl">
          {data.yoy === null ? (
            <span className="text-muted-foreground">Not enough {data.year - 1} data to compare</span>
          ) : (
            <>
              <span className={data.yoy >= 0 ? "text-emerald-400" : "text-red-400"}>
                {data.yoy >= 0 ? "▲" : "▼"} {Math.abs(data.yoy).toFixed(1)}%
              </span>
              <span className="text-muted-foreground"> vs same date {data.year - 1}</span>
            </>
          )}
        </div>
      </div>
      <div className="grid gap-5">
        <Tile label="This month" value={formatPesoCompact(data.current[data.month] ?? 0)} note={MONTHS[data.month]} />
        <Tile label="E-payment share" value={pct(epayShare)} note={`of CY ${data.year} collections`} />
      </div>
      <div className="grid gap-5">
        <Tile label="Transfer tax computed" value={data.transferTaxCount.toLocaleString("en-US")} note={`${data.unpaidCount.toLocaleString("en-US")} unpaid`} />
        <Tile label="Unpaid transfer tax" value={formatPesoCompact(data.unpaidAmount)} note="Amount due, not yet paid" />
      </div>
    </div>
  )
}

const AXIS = { fill: "var(--muted-foreground)", fontSize: 16 }

function TrendSlide({ data }: { data: TvData }) {
  const rows = MONTHS.map((m, i) => ({ month: m, current: i <= data.month ? data.current[i] : null, previous: data.previous[i] }))
  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex gap-6 text-base text-muted-foreground">
        <span className="flex items-center gap-2"><i className="h-1 w-6 rounded bg-[var(--chart-1)]" />{data.year}</span>
        <span className="flex items-center gap-2"><i className="w-6 border-t-2 border-dashed border-[var(--chart-2)]" />{data.year - 1}</span>
      </div>
      <LineChart width={1184} height={410} data={rows} margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tick={AXIS} tickMargin={10} />
        <YAxis tickLine={false} axisLine={false} tick={AXIS} width={80} tickFormatter={(v) => formatPesoCompact(v)} />
        <Line dataKey="previous" stroke="var(--chart-2)" strokeWidth={2.5} strokeDasharray="6 6" dot={false} isAnimationActive={false} />
        <Line dataKey="current" stroke="var(--chart-1)" strokeWidth={4} dot={{ r: 5, fill: "var(--chart-1)", strokeWidth: 0 }} connectNulls={false} isAnimationActive={false} />
      </LineChart>
    </div>
  )
}

function FundSlide({ funds }: { funds: FundShare[] }) {
  const total = funds.reduce((s, f) => s + f.amount, 0)
  const max = Math.max(1, ...funds.map((f) => f.amount))
  if (!total) return <Empty>No collections recorded yet this year.</Empty>
  const { shown } = topWithRest(funds, 6)
  return (
    <ul className="flex h-full flex-col justify-center gap-7">
      {shown.map((f) => (
        <li key={f.code}>
          <div className="mb-2.5 flex items-baseline justify-between text-2xl">
            <span>{f.name}</span>
            <span className="text-muted-foreground">
              <span className="font-semibold text-foreground">{formatPesoCompact(f.amount)}</span> · {Math.round((f.amount / total) * 100)}%
            </span>
          </div>
          <div className="h-4 rounded-full bg-muted">
            <div className="h-4 rounded-full bg-primary" style={{ width: `${Math.max(0.6, (f.amount / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function Donut({ slices, size }: { slices: Slice[]; size: number }) {
  const drawn = slices.filter((s) => s.amount > 0)
  if (!drawn.length) return <div className="grid shrink-0 place-items-center rounded-full border-[28px] border-muted text-muted-foreground" style={{ width: size, height: size }}>None</div>
  return (
    <PieChart width={size} height={size}>
      <Pie
        data={drawn}
        dataKey="amount"
        innerRadius={size * 0.33}
        outerRadius={size / 2 - 2}
        paddingAngle={drawn.length > 1 ? 1 : 0}
        stroke="var(--background)"
        strokeWidth={3}
        startAngle={90}
        endAngle={-270}
        isAnimationActive={false}
      >
        {drawn.map((s) => (
          <Cell key={s.group} fill={`var(--cat-${s.color})`} />
        ))}
      </Pie>
    </PieChart>
  )
}

function Channel({ title, total, slices }: { title: string; total: number; slices: Slice[] }) {
  const { shown, rest } = topWithRest(slices, 5)
  return (
    <div className="flex items-center gap-8 rounded-2xl bg-card p-7">
      <Donut slices={slices} size={230} />
      <div className="min-w-0 flex-1">
        <div className="text-xl text-muted-foreground">{title}</div>
        <div className="mb-4 text-[40px] font-semibold leading-tight">{formatPesoCompact(total)}</div>
        <ul className="space-y-2 text-lg">
          {shown.map((s) => (
            <li key={s.group} className="flex items-center gap-3">
              <span className="size-3.5 shrink-0 rounded-sm" style={{ background: `var(--cat-${s.color})` }} />
              <span className={cn("min-w-0 flex-1 truncate", !s.amount && "text-muted-foreground")}>{s.label}</span>
              <span className="text-muted-foreground">{s.amount ? pct(s.share) : "—"}</span>
            </li>
          ))}
          {rest > 0 && <li className="pl-6 text-muted-foreground">+{rest} more</li>}
        </ul>
      </div>
    </div>
  )
}

function BreakdownSlide({ b }: { b: ReturnType<typeof breakdown> }) {
  if (!b.total) return <Empty>No collections recorded yet this year.</Empty>
  const epayShare = b.epayTotal / b.total
  return (
    <div className="flex h-full flex-col gap-5">
      <div>
        <div className="mb-2 flex items-baseline justify-between text-xl">
          <span className="text-muted-foreground">Total <span className="text-3xl font-semibold text-foreground">{formatPesoCompact(b.total)}</span></span>
          <span className="text-muted-foreground">E-payment <span className="font-semibold text-foreground">{pct(epayShare)}</span></span>
        </div>
        <div className="flex h-3 gap-1 overflow-hidden rounded-full">
          <div className="bg-[var(--cat-0)]" style={{ flexGrow: b.otcTotal }} />
          {b.epayTotal > 0 && <div className="min-w-2 bg-[var(--cat-1)]" style={{ flexGrow: b.epayTotal }} />}
        </div>
      </div>
      <div className="grid flex-1 grid-cols-2 gap-5">
        <Channel title="Over the counter" total={b.otcTotal} slices={b.otc} />
        <Channel title="E-payment" total={b.epayTotal} slices={b.epay} />
      </div>
    </div>
  )
}

function ByUserSlide({ rows }: { rows: ComputedRow[] }) {
  const period = defaultPeriod(rows, "month")
  const data = countsByUser(rows, "month", period)
  const total = data.reduce((s, r) => s + r.total, 0)
  const max = Math.max(1, ...data.map((r) => r.total))
  const { shown, rest } = topWithRest(data, 7)
  return (
    <div className="flex h-full flex-col">
      <p className="-mt-4 mb-6 text-lg text-muted-foreground">
        {periodLabel(period, "month")} · {total} {total === 1 ? "computation" : "computations"}
      </p>
      {data.length === 0 ? (
        <Empty>No transfer tax computed this month.</Empty>
      ) : (
        <ul className="flex flex-1 flex-col justify-center gap-5">
          {shown.map((r) => (
            <li key={r.user}>
              <div className="mb-2 flex items-baseline justify-between text-2xl">
                <span className="truncate">{r.user}</span>
                <span className="font-semibold">{r.total}</span>
              </div>
              <div className="h-3.5 rounded-full bg-muted">
                <div className="h-3.5 rounded-full bg-primary" style={{ width: `${(r.total / max) * 100}%` }} />
              </div>
            </li>
          ))}
          {rest > 0 && <li className="text-lg text-muted-foreground">+{rest} more</li>}
        </ul>
      )}
    </div>
  )
}

const STATUS = [
  { key: "paid", label: "Paid", color: "var(--chart-3)" },
  { key: "unpaid", label: "Unpaid", color: "var(--chart-4)" },
  { key: "voided", label: "Voided", color: "var(--chart-5)" },
] as const

function StatusSlide({ rows }: { rows: StatusRow[] }) {
  const recent = rows.slice(-6)
  if (!recent.some((r) => r.paid + r.unpaid + r.voided > 0)) return <Empty>No computations yet this year.</Empty>
  return (
    <div className="flex h-full flex-col">
      <div className="mb-3 flex gap-6 text-base text-muted-foreground">
        {STATUS.map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <i className="size-3.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <BarChart width={1184} height={410} data={recent} margin={{ top: 24, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tick={AXIS} tickMargin={10} />
        <YAxis tickLine={false} axisLine={false} tick={AXIS} width={48} allowDecimals={false} />
        {STATUS.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            stackId="s"
            fill={s.color}
            stroke="var(--background)"
            strokeWidth={2}
            maxBarSize={72}
            radius={i === STATUS.length - 1 ? [6, 6, 0, 0] : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </div>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full place-items-center text-2xl text-muted-foreground">{children}</div>
}
