import Link from "next/link"

import { formatPeso } from "@/lib/format"
import { cn } from "@/lib/utils"

export type RecentTransferTax = {
  id: string
  controlNo: string
  transferee: string
  type: string
  status: "paid" | "unpaid" | "voided"
  amountDue: number
  href: string | null
}

const PILL: Record<RecentTransferTax["status"], string> = {
  paid: "text-emerald-700 border-emerald-200 dark:text-emerald-400 dark:border-emerald-900",
  unpaid: "text-amber-700 border-amber-200 dark:text-amber-400 dark:border-amber-900",
  voided: "text-muted-foreground",
}

export function RecentTransferTaxTable({ rows }: { rows: RecentTransferTax[] }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-muted-foreground">No transfer tax computed yet.</p>
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-2 pb-2 font-medium">Control no.</th>
            <th className="px-2 pb-2 font-medium">Transferee</th>
            <th className="hidden px-2 pb-2 font-medium sm:table-cell">Type</th>
            <th className="px-2 pb-2 font-medium">Status</th>
            <th className="px-2 pb-2 text-right font-medium">Amount due</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t transition-colors hover:bg-muted/50">
              <td className="whitespace-nowrap px-2 py-2.5">
                {r.href ? <Link href={r.href} className="hover:underline">{r.controlNo}</Link> : r.controlNo}
              </td>
              <td className="max-w-[180px] truncate px-2 py-2.5">{r.transferee}</td>
              <td className="hidden px-2 py-2.5 text-muted-foreground sm:table-cell">{r.type}</td>
              <td className="px-2 py-2.5">
                <span className={cn("rounded-full border px-2 py-0.5 text-[11px] capitalize", PILL[r.status])}>{r.status}</span>
              </td>
              <td className="whitespace-nowrap px-2 py-2.5 text-right">{formatPeso(r.amountDue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
