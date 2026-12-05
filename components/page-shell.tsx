import * as React from "react"

import { AppSidebar } from "@/components/app-sidebar"
import { SiteHeader } from "@/components/site-header"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

/** The one frame every signed-in page uses: sidebar, header with breadcrumb, and a calm content area. */
export function PageShell({
  user,
  children,
  className,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  user: any
  children: React.ReactNode
  className?: string
}) {
  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 60)",
          "--header-height": "calc(var(--spacing) * 14)",
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" user={user} />
      <SidebarInset className="min-w-0">
        <SiteHeader role={user?.role} />
        <main className={cn("mx-auto flex w-full min-w-0 max-w-7xl flex-1 flex-col px-4 py-6 lg:px-8 lg:py-8", className)}>
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

/** Page title + one-line description + optional actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 print:hidden">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  )
}
