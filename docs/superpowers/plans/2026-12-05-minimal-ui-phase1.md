# Minimalist UI Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Calm shell (sidebar, header with breadcrumb + quick search, neutral theme) and a rebuilt dashboard.

**Architecture:** One nav config (`lib/nav.ts`) feeds sidebar, breadcrumb and quick search. Dashboard numbers come from pure functions in `lib/dashboard-stats.ts` (unit-tested), rendered by small client chart components using the existing recharts/shadcn `ChartContainer`.

**Tech Stack:** Next.js 16, React 19, Tailwind 4, shadcn/ui, recharts 2, tsx --test.

**Spec:** `docs/superpowers/specs/2026-12-05-minimal-ui-phase1-design.md`

## Global Constraints
- No changes to data, APIs, or business logic. No new dependencies.
- One accent: `--primary` blue (`oklch(0.55 0.17 255)`), everything else neutral; no gradients.
- Admin nav group visible only when `user.role === "ADMIN"`.
- Currency formatting: `₱` with `en-PH`/`en-US` grouping; compact `₱ 184.2M` in KPIs.

## Review Focus
- Empty year (no collections yet / January 1): charts and KPIs render zeros, no NaN/Infinity. → tests in Task 2.
- No previous-year data: YoY delta shows "—", not "+Infinity%". → Task 2.
- Unknown/nested route (e.g. `/transfertax/abc/edit`, `/newTransferTax/summary/123`): breadcrumb falls back to nearest known parent. → Task 1.
- Transfer tax status strings vary in case ("Paid", "unpaid", "pending approval", "voided"): bucket case-insensitively. → Task 2.
- Non-admin user: Admin links absent from sidebar *and* quick search. → Task 1.

---

### Task 1: Nav config, sidebar, header

**Files:**
- Create: `lib/nav.ts`, `lib/nav.test.ts`, `components/quick-search.tsx`
- Modify: `components/app-sidebar.tsx`, `components/nav-main.tsx`, `components/site-header.tsx`, `app/globals.css`

**Interfaces:**
- Produces: `NAV_GROUPS: NavGroup[]` where `NavGroup = { label?: string; adminOnly?: boolean; items: NavItem[] }`, `NavItem = { title: string; url: string; icon: Icon; keywords?: string[] }`; `navForRole(role?: string): NavGroup[]`; `breadcrumbFor(pathname: string): { group?: string; title: string }`.

- [ ] Tests: `breadcrumbFor("/")` → `{title:"Dashboard"}`; `breadcrumbFor("/viewTransferTaxList")` → `{group:"Transfer Tax", title:"Transactions"}`; `breadcrumbFor("/transfertax/abc/edit")` → title "Transfer tax"/fallback non-empty; `breadcrumbFor("/admin/users")` → group "Admin"; `navForRole("USER")` has no group with `adminOnly`; `navForRole("ADMIN")` includes "Users".
- [ ] Run `npx tsx --test lib/nav.test.ts` → FAIL, implement, → PASS.
- [ ] Sidebar renders `navForRole(user.role)`, active item via `usePathname()` (`isActive`), drop `NavDocuments`/`NavSecondary` usage, Settings in footer group.
- [ ] Header: breadcrumb + `QuickSearch` (Dialog + Input filtering `navForRole` items; ⌘K/Ctrl+K opens; Enter/click navigates). Keep `AdminNotifications`.
- [ ] Theme tokens in `globals.css`: accent primary, softer borders, `--background` warm off-white.
- [ ] Commit.

### Task 2: Dashboard stats functions

**Files:** Create `lib/dashboard-stats.ts`, `lib/dashboard-stats.test.ts`

**Interfaces (produces):**
- `monthlyTotals(records: {date: string|Date; totalAmount: unknown}[]): number[]` (length 12)
- `cumulative(values: number[]): number[]`
- `yoyToDate(cur: number[], prev: number[], monthIndex: number, dayFraction: number): number | null` — % change of current YTD vs previous YTD at same point; null if prev YTD is 0.
- `statusByMonth(rows: {dateComputed: string; paymentStatus: string; status: string}[], year: number): {month: string; paid: number; unpaid: number; voided: number}[]` — voided if `status` includes "void"; else paid if paymentStatus === "paid" (case-insensitive); else unpaid. Only months up to current month for the current year.

- [ ] Tests for each incl. empty input (zeros, null YoY), mixed-case statuses.
- [ ] FAIL → implement → PASS. Commit.

### Task 3: Dashboard UI

**Files:** Create `components/dashboard/kpi-strip.tsx`, `components/dashboard/collections-trend.tsx`, `components/dashboard/fund-bars.tsx`, `components/dashboard/transfer-status-chart.tsx`, `components/dashboard/recent-transfer-tax.tsx`; Modify `app/page.tsx`.

- [ ] `app/page.tsx` computes props with Task 2 functions, renders: page title + subtitle, KPI strip (Total collections + YoY, This month, Transfer tax computed + unpaid count, Unpaid amount due), grid [trend 2/3 | fund bars 1/3], grid [status 1/3 | recent 5 with "View all" → `/viewTransferTaxList`].
- [ ] Trend: recharts LineChart/Area, current = `var(--primary)`, previous = muted grey, Cumulative/Monthly toggle, tooltip.
- [ ] Status: stacked BarChart, paid=green, unpaid=amber, voided=grey, legend + tooltip.
- [ ] `npx tsc --noEmit` clean for touched files; `npm test` passes. Commit.

### Task 4: Verify in browser
- [ ] `npm run dev`, log in, check dashboard + 3 other pages at desktop and narrow width; screenshot.
