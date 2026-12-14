import {
  IconBuildingSkyscraper,
  IconBus,
  IconCalculator,
  IconCalendarOff,
  IconHistory,
  IconLayoutDashboard,
  IconListDetails,
  IconReceipt,
  IconSettings,
  IconSignature,
  IconTicket,
  IconUsers,
  IconCash,
  type Icon,
} from "@tabler/icons-react"
import { SIGNATORY_MANAGER_ROLES } from "./signatories"

export type NavItem = {
  title: string
  url: string
  icon: Icon
  keywords?: string[]
  /** other paths that count as this item */
  also?: string[]
  /** only these roles see it (default: everyone) */
  roles?: string[]
}
export type NavGroup = { label?: string; items: NavItem[] }
export type Crumb = { group?: string; title: string }

/** The one source of truth for the sidebar, the breadcrumb and quick search. */
export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { title: "Dashboard", url: "/", icon: IconLayoutDashboard, keywords: ["home", "overview"] },
      { title: "Collections", url: "/cashier/collections", icon: IconCash, keywords: ["cashier", "record collection", "daily"] },
    ],
  },
  {
    label: "Transfer Tax",
    items: [
      { title: "New computation", url: "/newTransferTax", icon: IconCalculator, keywords: ["compute", "transfer tax"] },
      {
        title: "Transactions",
        url: "/viewTransferTaxList",
        icon: IconListDetails,
        keywords: ["transfer tax list", "approve", "payment"],
        also: ["/viewOldTransferTaxList"],
      },
      { title: "Properties", url: "/viewPropertyList", icon: IconBuildingSkyscraper, keywords: ["property list", "tax dec"] },
    ],
  },
  {
    label: "Programs",
    items: [
      { title: "Food Voucher", url: "/foodvoucher", icon: IconTicket, keywords: ["voucher", "redemption"] },
      { title: "Voucher Settlement", url: "/foodvoucherExternalSettlement", icon: IconReceipt, keywords: ["settlement", "liquidation"] },
      { title: "Libreng Sakay", url: "/librengsakay", icon: IconBus, keywords: ["bus", "trips"] },
    ],
  },
  {
    label: "Admin",
    items: [
      { title: "Users", url: "/admin/users", icon: IconUsers, keywords: ["user management", "accounts"], roles: ["ADMIN"] },
      {
        title: "Signatories",
        url: "/settings#signatory",
        icon: IconSignature,
        keywords: ["head of office", "approver", "universal signatory"],
        roles: [...SIGNATORY_MANAGER_ROLES],
      },
      {
        title: "Holidays",
        url: "/settings#holidays",
        icon: IconCalendarOff,
        keywords: ["holiday", "non-working day", "local holiday", "due date"],
        roles: [...SIGNATORY_MANAGER_ROLES],
      },
      {
        title: "ETRACS payments",
        url: "/settings#etracs",
        icon: IconReceipt,
        keywords: ["etracs", "payment order", "order of payment", "barcode", "item account", "gateway"],
        roles: ["ADMIN"],
      },
    ],
  },
]

/** Pages reachable from inside other pages or quick search, not the sidebar. */
export const EXTRA_PAGES: (NavItem & { group?: string })[] = [
  { title: "Add property", url: "/realproperty", group: "Transfer Tax", icon: IconBuildingSkyscraper, keywords: ["add property details", "new property"] },
  { title: "Old records", url: "/viewOldTransferTaxList", group: "Transfer Tax", icon: IconHistory, keywords: ["old transfer tax", "transactions"] },
  { title: "Transfer tax record", url: "/transfertax", group: "Transfer Tax", icon: IconListDetails },
  { title: "Collection settings", url: "/cashier/settings", icon: IconSettings, keywords: ["fund", "category", "cashier"] },
  { title: "Settings", url: "/settings", icon: IconSettings, keywords: ["profile", "account", "password"] },
]

/** The nav a role sees: items limited by `roles` are dropped, then any group left empty. */
export function navForRole(role?: string): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(role ?? "")) })).filter(
    (g) => g.items.length > 0,
  )
}

const humanize = (segment: string) => {
  const words = decodeURIComponent(segment).replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** Nearest known page for a path: exact match first, then the longest matching parent. */
export function breadcrumbFor(pathname: string): Crumb {
  const path = pathname.replace(/\/+$/, "") || "/"
  const known: Array<{ url: string; crumb: Crumb }> = [
    ...NAV_GROUPS.flatMap((g) =>
      g.items.map((i) => ({ url: i.url, crumb: g.label ? { group: g.label, title: i.title } : { title: i.title } })),
    ),
    ...EXTRA_PAGES.map((p) => ({ url: p.url, crumb: p.group ? { group: p.group, title: p.title } : { title: p.title } })),
  ]
  let best: { url: string; crumb: Crumb } | undefined
  for (const k of known) {
    const hit = k.url === "/" ? path === "/" : path === k.url || path.startsWith(k.url + "/")
    if (hit && (!best || k.url.length > best.url.length)) best = k
  }
  if (best) return best.crumb
  return { title: humanize(path.split("/").filter(Boolean)[0] ?? "Dashboard") }
}

const matches = (pathname: string, url: string) =>
  url === "/" ? pathname === "/" : pathname === url || pathname.startsWith(url + "/")

export function isActivePath(pathname: string, url: string, also: string[] = []): boolean {
  return [url, ...also].some((u) => matches(pathname, u))
}
