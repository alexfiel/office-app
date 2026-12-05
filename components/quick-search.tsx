"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { IconSearch } from "@tabler/icons-react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { EXTRA_PAGES, navForRole, type NavItem } from "@/lib/nav"
import { cn } from "@/lib/utils"

type Entry = NavItem & { group?: string }

export function QuickSearch({ role }: { role?: string }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [index, setIndex] = React.useState(0)

  const entries: Entry[] = React.useMemo(
    () => [
      ...navForRole(role).flatMap((g) => g.items.map((i) => ({ ...i, group: g.label }))),
      ...EXTRA_PAGES,
    ],
    [role],
  )

  const results = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return entries
    return entries.filter((e) =>
      [e.title, e.group ?? "", ...(e.keywords ?? [])].some((s) => s.toLowerCase().includes(q)),
    )
  }, [entries, query])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  React.useEffect(() => setIndex(0), [query, open])

  const go = (entry?: Entry) => {
    if (!entry) return
    setOpen(false)
    setQuery("")
    router.push(entry.url)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-8 w-64 items-center gap-2 rounded-md border bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:text-foreground md:flex"
      >
        <IconSearch className="size-4" stroke={1.6} />
        <span>Go to page…</span>
        <kbd className="ml-auto rounded border px-1.5 text-[10px] font-medium">Ctrl K</kbd>
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search pages"
        className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground md:hidden"
      >
        <IconSearch className="size-4" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogTitle className="sr-only">Go to page</DialogTitle>
          <div className="flex items-center gap-2 border-b px-3">
            <IconSearch className="size-4 text-muted-foreground" stroke={1.6} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)) }
                if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)) }
                if (e.key === "Enter") { e.preventDefault(); go(results[index]) }
              }}
              placeholder="Search pages…"
              className="h-11 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul className="max-h-80 overflow-y-auto p-1.5">
            {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No matching page</li>}
            {results.map((r, i) => (
              <li key={r.url}>
                <button
                  type="button"
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => go(r)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm",
                    i === index && "bg-muted",
                  )}
                >
                  <r.icon className="size-4 text-muted-foreground" stroke={1.6} />
                  <span>{r.title}</span>
                  {r.group && <span className="ml-auto text-xs text-muted-foreground">{r.group}</span>}
                </button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  )
}
