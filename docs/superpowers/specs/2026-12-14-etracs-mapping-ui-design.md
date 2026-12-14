# ETRACS ↔ newTransferTax mapping screen — design

## Intent
Administrators set up, in one screen, everything newTransferTax needs to issue ETRACS orders of payment
through the gateway, and see at a glance what is still missing before `PAYMENT_PROVIDER=etracs` can be switched on.
Today the payment-order type and barcode connection live only in `.env`.

## Goals
- Settings → ETRACS payments gains:
  1. **Payment-order type** picker, filled from the gateway (`GET /v1/payment-order-types`, scope `catalog:read`),
     with a manual-entry fallback when the gateway cannot be reached.
  2. **Barcode connection** text field (the gateway has no list endpoint for connections).
  3. **Mapping preview**: newTransferTax → ETRACS, one row each for Transfer tax, Surcharge, Interest (item accounts),
     Order type and Connection. Missing pieces in red; a "Ready to switch on" / "Not ready: …" line.
  4. **Test connection** button: gateway reachable (token + catalog call), saved order type is among the allowed ones.
- Both values are stored in the database and win over `.env` (`ETRACS_PAYMENTORDER_TYPE`,
  `ETRACS_PAYMENTORDER_CONNECTION`), which stay as fallbacks — the same pattern as the item accounts.
- `issueBill` reads the stored values.

## Non-goals
- Changing `PAYMENT_PROVIDER` from the UI (stays a deliberate server change; the screen only shows it).
- A per-transaction ↔ ETRACS order list.
- Editing gateway secrets from the UI.

## Approaches
- **A. New `EtracsConfig` table (key, value, title)** — chosen. Clean, one small migration, mirrors `EtracsAccount`.
- B. Reuse `EtracsAccount` with extra keys — no migration, but mixes item accounts with other settings and every
  reader of that table must filter them out.
- C. Write `.env` from the UI — needs a restart, files not writable in Docker; rejected.

## Builder's calls
- Keys: `PAYMENT_ORDER_TYPE` (value = objid, title = ETRACS title), `CONNECTION` (empty = gateway's first allowed).
- Server actions in `lib/actions/etracs-actions.ts`, admin only; resolution helper (DB → env → none) in
  `lib/payments/transfer-tax-bills.ts`; pure readiness check in `lib/transfer-tax-billing.ts` with tests.
