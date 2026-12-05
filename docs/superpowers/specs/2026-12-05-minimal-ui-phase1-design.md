# Minimalist UI — Phase 1 (shell, navigation, dashboard)

Approved by the user on 2026-12-05 from the mockup at `../design-mockup/dashboard.html`.

## Intent
The app feels cluttered: 15 sidebar links in 5 groups with code-style labels, dead links, no sense of
"where am I", and a dashboard of many colored cards plus a 1,578-line table. Goal: calm, minimalist,
elegant UI where navigation is obvious, with better charts.

## Goals (phase 1)
- Sidebar: 3 short groups, plain names, active-page highlight, no dead items.
- Header: breadcrumb from the current route + a quick page search (⌘K / Ctrl+K).
- Theme: neutral greys, one blue accent, thin borders, no gradients.
- Dashboard: 4-number KPI strip, cumulative YTD vs last year chart (with Monthly toggle),
  ranked "By fund" bars, monthly transfer-tax status stacked bars, latest-5 transfer tax table.

## Non-goals
- Restyling forms/tables of the other 17 pages (phase 2).
- Merging current/old transfer tax list pages, or searching by control/TD number (needs API; later).
- Any change to data, APIs, or business logic.

## Approaches
1. **Change shared components only** (`AppSidebar`, `SiteHeader`, `globals.css`) + rewrite dashboard. *(chosen)*
   Every page already renders these, so all pages get the new nav with no per-page edits. Low risk.
2. Move pages into an `(app)` route group with one layout. Cleaner long term, but touches all 18
   pages and their auth/user plumbing — saved for phase 2 if wanted.

## Decisions (builder's calls)
- Nav: Dashboard, Collections (`/cashier/collections`) · Transfer Tax: New computation (`/newTransferTax`),
  Transactions (`/viewTransferTaxList`), Old records (`/viewOldTransferTaxList`), Properties (`/viewPropertyList`)
  · Programs: Food Voucher, Voucher Settlement (`/foodvoucherExternalSettlement`), Libreng Sakay
  · Admin (ADMIN role only): Users, Signatories · footer: Settings, Collection settings moves under Settings group.
  "Add property" (`/realproperty`) stays reachable via quick search and from Properties.
- KPI 4 uses existing data (unpaid transfer-tax amount) instead of food vouchers, to avoid new queries.
- `components/data-table.tsx`, `section-cards.tsx`, old chart files are left in place, unused, for phase 2 cleanup.
