# ETRACS ↔ newTransferTax Mapping Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Settings → ETRACS payments lets an admin pick the payment-order type, set the barcode connection, test the gateway, and see a mapping preview with what is missing.

**Architecture:** New `EtracsConfig` table (DB value wins over `.env`). Pure readiness rule in `lib/transfer-tax-billing.ts` (tested). Server actions in `lib/actions/etracs-actions.ts`. UI added to `components/admin-etracs-settings.tsx`. `issueBill` reads the resolved values.

**Tech Stack:** Next.js server actions, Prisma/Postgres, `node:test` via `tsx --test`, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-14-etracs-mapping-ui-design.md`

## Global Constraints
- Admin only (`user.role === "ADMIN"`) for every new action, same messages style as existing ones.
- DB value → env fallback (`ETRACS_PAYMENTORDER_TYPE`, `ETRACS_PAYMENTORDER_CONNECTION`) → none.
- `PAYMENT_PROVIDER` is not editable from the UI.
- Empty connection = gateway's first allowed connection (send `undefined`).

## Review Focus
- Gateway down / not configured: type picker falls back to a text input; saving still works with a warning.
- Saved type no longer allowed for the client: preview and Test connection show it in red.
- Clearing a value deletes the row so the env fallback applies again.
- Whitespace-only input treated as empty.
- Type objid format: `ITEM_CODE`-like check `/^[A-Za-z0-9_.:-]{1,100}$/`.

---

### Task 1: Readiness rule + `EtracsConfig` table + resolution

**Files:**
- Modify: `prisma/schema.prisma`, new migration `prisma/migrations/20261214230000_add_etracs_config/migration.sql`
- Modify: `lib/transfer-tax-billing.ts`, `lib/transfer-tax-billing.test.ts`
- Modify: `lib/payments/transfer-tax-bills.ts`

**Interfaces — Produces:**
- `model EtracsConfig { key String @id; value String; title String?; updatedById String?; updatedAt DateTime @updatedAt }`
- `ETRACS_CONFIG_KEYS = ["PAYMENT_ORDER_TYPE", "CONNECTION"] as const`, `ETRACS_CONFIG_ENV` mapping to the two env names, `CONFIG_VALUE = /^[A-Za-z0-9_.:-]{1,100}$/`
- `etracsReadiness(m: { gateway: boolean; orderType: string | null; accounts: Record<EtracsAccountKey, string | null> }): { ready: boolean; missing: string[] }` — missing labels: `"Gateway connection"`, `"Payment order type"`, then `ETRACS_ACCOUNT_LABEL[k]` for each unset account. Connection is never missing.
- `etracsConfig(): Promise<{ orderType: string | null; orderTypeTitle: string | null; connection: string | null; source: { orderType: "settings"|"env"|"none"; connection: "settings"|"env"|"none" } }>` in `transfer-tax-bills.ts`

- [ ] **Step 1: Tests** in `transfer-tax-billing.test.ts`, `describe("etracsReadiness")`:
  - all set → `{ ready: true, missing: [] }`
  - gateway false, type null, INTEREST null → `missing` deep-equals `["Gateway connection", "Payment order type", "Interest (2% a month)"]`, `ready: false`
- [ ] **Step 2:** `npm test` → FAIL (`etracsReadiness` not exported)
- [ ] **Step 3:** Implement `etracsReadiness`, constants; add model + migration SQL (`CREATE TABLE "EtracsConfig" (...)`); `npx prisma generate`; `etracsConfig()`; in `issueBill` replace the two `process.env` reads with `etracsConfig()` and change the error to `"No ETRACS payment order type set. Set it in Settings → ETRACS payments."`
- [ ] **Step 4:** `npm test` PASS; `npx prisma migrate deploy`; `npx tsc --noEmit` clean
- [ ] **Step 5:** Commit

### Task 2: Server actions

**Files:** Modify `lib/etracs/gateway.ts`, `lib/actions/etracs-actions.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
- `gateway.paymentOrderTypes(): Promise<{ id: string; title: string }[]>` (`GET /v1/payment-order-types`, `.data`)
- `EtracsSettings` gains `config: Awaited<ReturnType<typeof etracsConfig>>` and `readiness: { ready: boolean; missing: string[] }`
- `listEtracsOrderTypes(): Promise<{ error?: string; types?: { id: string; title: string }[] }>`
- `saveEtracsConfig(key: string, value: string): Promise<{ error?: string; success?: true; title?: string | null; warning?: string }>` — empty → delete row; type is checked against `paymentOrderTypes()` (not in list → error `"This app may not use payment order type X."`; gateway failure → save with warning `Saved without checking: …`); title stored for the type.
- `testEtracsConnection(): Promise<{ error?: string; checks?: { label: string; ok: boolean; detail?: string }[] }>` — checks: `"Gateway reachable"` (types call succeeds), `"Payment order type allowed"` (resolved type in list), `"Item accounts found"` (each set code via `gateway.itemAccount`, detail lists missing ones).

- [ ] **Step 1:** Implement; all actions start with the admin check; `revalidatePath("/settings")` on save.
- [ ] **Step 2:** `npx tsc --noEmit` and `npm run lint` clean on changed files
- [ ] **Step 3:** Commit

### Task 3: UI

**Files:** Modify `components/admin-etracs-settings.tsx` (new sections go between the status block and "ETRACS item accounts"; split into `components/admin-etracs-mapping.tsx` if the file passes ~350 lines).

**Interfaces — Consumes:** Task 2 actions and `EtracsSettings.config/readiness`.

- [ ] **Step 1: Mapping preview** — heading "newTransferTax → ETRACS"; rows: Transfer tax / Surcharge / Interest → item code + title, Payment order type → title (objid), Barcode connection → value or "Gateway default". Unset rows red (`text-destructive`) with "Not set". Below: green "Ready to switch on ETRACS" or red "Not ready: " + `missing.join(", ")`. Source note per row ("from server environment") when source is `env`.
- [ ] **Step 2: Order type** — on mount call `listEtracsOrderTypes`; success → `Select` of `title (id)`; error → `Input` + note with the error. Save button → `saveEtracsConfig("PAYMENT_ORDER_TYPE", v)`, toast like `AccountRow`, reload.
- [ ] **Step 3: Connection** — `Input` + Save → `saveEtracsConfig("CONNECTION", v)`; placeholder "Gateway default".
- [ ] **Step 4: Test connection** button → list of ✓/✗ with details, reusing the existing `flag` style.
- [ ] **Step 5:** `npx tsc --noEmit`, `npm run lint`, `npm test`; load `/settings` as admin in the dev server: gateway off → fallback input and red items; no console errors.
- [ ] **Step 6:** Update `docs/etracs-payments.md` (type and connection now set in Settings; env is fallback). Commit.
