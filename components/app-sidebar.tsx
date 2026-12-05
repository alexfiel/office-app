"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { IconSettings } from "@tabler/icons-react"

import { NavMain } from "@/components/nav-main"
import { NavUser } from "@/components/nav-user"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { isActivePath, navForRole } from "@/lib/nav"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function AppSidebar({ user, ...props }: React.ComponentProps<typeof Sidebar> & { user: any }) {
  const pathname = usePathname() ?? "/"
  const groups = navForRole(user?.role)

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader className="px-3 pt-4 pb-2">
        <Link href="/" className="flex items-center gap-2.5 px-2">
          <img src="/cto_logo.png" alt="" className="size-6 object-contain" />
          <span className="text-sm font-semibold tracking-tight">City Treasurer</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-0 px-1">
        {groups.map((group, i) => (
          <NavMain key={group.label ?? i} label={group.label} items={group.items} pathname={pathname} />
        ))}
      </SidebarContent>
      <SidebarFooter className="gap-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={isActivePath(pathname, "/settings")} className="text-sidebar-foreground/70">
              <Link href="/settings">
                <IconSettings />
                <span>Settings</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  )
}
