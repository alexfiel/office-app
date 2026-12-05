"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const TABS = [
  { href: "/viewTransferTaxList", label: "Current" },
  { href: "/viewOldTransferTaxList", label: "Old records" },
]

/** Switch between the current and the old transfer tax lists, which live in different tables. */
export function TransferTaxListTabs() {
  const pathname = usePathname()
  return (
    <nav className="mb-6 inline-flex rounded-lg border p-0.5 text-sm print:hidden">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
            pathname === t.href && "bg-muted text-foreground font-medium",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  )
}
