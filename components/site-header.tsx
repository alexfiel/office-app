"use client"

import { usePathname } from "next/navigation"

import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { AdminNotifications } from "@/components/admin-notifications"
import { QuickSearch } from "@/components/quick-search"
import { breadcrumbFor } from "@/lib/nav"

export function SiteHeader({ role }: { role?: string }) {
  const crumb = breadcrumbFor(usePathname() ?? "/")

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height) print:hidden">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1 text-muted-foreground" />
        <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
          {crumb.group && (
            <>
              <span className="truncate text-muted-foreground">{crumb.group}</span>
              <span className="text-muted-foreground/50">/</span>
            </>
          )}
          <h1 className="truncate font-medium">{crumb.title}</h1>
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <QuickSearch role={role} />
          <AdminNotifications />
        </div>
      </div>
    </header>
  )
}
