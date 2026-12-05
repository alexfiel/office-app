import { formatPesoCompact, formatPeso } from "@/lib/format"

export type FundShare = { code: string; name: string; amount: number }

export function FundBars({ funds }: { funds: FundShare[] }) {
  const total = funds.reduce((s, f) => s + f.amount, 0)
  const max = Math.max(0, ...funds.map((f) => f.amount))
  if (!funds.length || total <= 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No collections recorded yet this year.</p>
  }
  return (
    <ul className="space-y-4">
      {funds.map((f) => (
        <li key={f.code} title={`${f.name}: ${formatPeso(f.amount)}`}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate">{f.name}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {formatPesoCompact(f.amount)} · {((f.amount / total) * 100).toFixed(0)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${max ? (f.amount / max) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
