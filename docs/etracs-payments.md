# ETRACS payments (newTransferTax)

Transfer tax orders of payment go to ETRACS through the **ETRACS Gateway** (`/home/cto/etracs-gateway`),
the same way vehicleApp does. This app never calls ETRACS directly.

## Switch

| Setting | Meaning |
|---|---|
| `PAYMENT_PROVIDER` | `manual` (default): staff capture the OR, mode "Captured Payment". `etracs`: approving issues an ETRACS order of payment; receipts come back by themselves, mode "Online". |
| `GATEWAY_URL`, `GATEWAY_CLIENT_ID`, `GATEWAY_CLIENT_SECRET` | Gateway client (below). |
| `GATEWAY_WEBHOOK_SECRET` | Signing secret of the webhook (two, comma-separated, while rotating). |
| `ETRACS_PAYMENTORDER_TYPE` | Fallback `paymentorder_type.objid` for transfer tax; pick it in **Settings → ETRACS payments** instead. |
| `ETRACS_PAYMENTORDER_CONNECTION` | Fallback barcode connection (set it in **Settings → ETRACS payments**); empty = the client's first allowed one. |
| `ETRACS_ITEM_TRANSFER_TAX`, `ETRACS_ITEM_SURCHARGE`, `ETRACS_ITEM_INTEREST` | Fallback item account codes; set them in **Settings → ETRACS payments** instead. |
| `ETRACS_SYNC_TOKEN` | Bearer token of `POST /api/payments/etracs/sync`; when set, the app runs it itself. |
| `ETRACS_SYNC_EVERY_MINUTES` | Catch-up interval (default 5; 0 = off). |
| `LGU_ADDRESS` | Payer address on the order (default "Tagbilaran City, Bohol"). |

## Gateway setup

```bash
# on the gateway
pnpm clients create --name "Transfer Tax" \
  --scopes orders:create,orders:read,orders:cancel,catalog:read,webhooks:manage \
  --types <paymentorder_type objid> --connections <connection> --max-amount <highest expected tax>
```

Register the webhook `https://<office-app>/api/webhooks/etracs` (`POST /v1/webhooks`) and put the secret it
returns once in `GATEWAY_WEBHOOK_SECRET`.

## Flow

1. **Approve** → order of payment issued (`TransferTaxBill`, refNo = bill id = idempotency key). A failure keeps
   the approval; staff use **Issue order of payment**.
2. The **computation sheet** prints the order's Code 128 barcode; the collector scans it.
3. **Paid** (webhook, catch-up feed, or **Check ETRACS**) → bill PAID, `capturedPayment` written with mode
   "Online", transaction `paid`.
4. **Edit, return for revision, recompute, notarial date correction, void, delete, manual capture** cancel the
   open order first. If the cashier already collected it, the receipt is recorded and the action stops.
5. **Validity date passed** → the sync recomputes as of today and reissues the order. An old order collected
   anyway is accepted (the receipt is legal) and its shortfall flagged "Underpaid ₱X".
6. **Receipt voided** in ETRACS → transaction back to approved / unpaid, flagged "Receipt voided".

Every step is logged in `PaymentEventLog` (Settings → ETRACS payments → Recent payment events).

## Switching on

1. Set the gateway variables above, then in **Settings → ETRACS payments** pick the payment order type, set the
   connection if needed and the three item accounts, until the mapping says "Ready to switch on ETRACS" and
   **Test connection** is all green.
2. Test on the gateway's development setup (fake ETRACS) first.
3. Set `PAYMENT_PROVIDER=etracs` and restart.
4. Transactions already approved show "Order not issued": use **Issue order** on each.
