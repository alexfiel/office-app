"use client"

import Link from "next/link"

import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar"
import { isActivePath, type NavItem } from "@/lib/nav"

export function NavMain({ items, label, pathname }: { items: NavItem[]; label?: string; pathname: string }) {
  return (
    <SidebarGroup className="py-1.5">
      {label && (
        <SidebarGroupLabel className="text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/45">
          {label}
        </SidebarGroupLabel>
      )}
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {items.map((item) => {
            const active = isActivePath(pathname, item.url, item.also)
            return (
              <SidebarMenuItem key={item.url}>
                <SidebarMenuButton
                  asChild
                  tooltip={item.title}
                  isActive={active}
                  className="text-sidebar-foreground/70 data-[active=true]:bg-background data-[active=true]:text-foreground data-[active=true]:shadow-[0_0_0_1px_var(--border)] data-[active=true]:font-medium"
                >
                  <Link href={item.url}>
                    <item.icon className="size-4" stroke={1.6} />
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}
