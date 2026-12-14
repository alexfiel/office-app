"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
    getEtracsSettings,
    runEtracsSyncNow,
    saveEtracsAccount,
    searchEtracsItemAccounts,
    type EtracsAccountRow,
    type EtracsSettings,
} from "@/lib/actions/etracs-actions";
import { AdminEtracsMapping } from "@/components/admin-etracs-mapping";

const ACTION_LABEL: Record<string, string> = {
    "bill.issued": "Order issued",
    "bill.issue_failed": "Order not issued",
    "bill.withdrawn": "Order cancelled",
    "bill.paid": "Paid",
    "bill.shortfall": "Underpaid",
    "bill.receipt_voided": "Receipt voided",
    "bill.cancelled_in_etracs": "Cancelled in ETRACS",
    "bill.paid_after_cancel": "Paid after cancel (review)",
    "bill.order_mismatch": "Order mismatch (review)",
    "bill.receipt_conflict": "Receipt conflict (review)",
    "bill.stray_order_cancelled": "Stray order cancelled",
    "bill.stray_order_cancel_failed": "Stray order cancel failed",
    "transaction.recomputed_for_order": "Recomputed for order",
};
const REVIEW = new Set(["bill.paid_after_cancel", "bill.order_mismatch", "bill.receipt_conflict", "bill.shortfall", "bill.stray_order_cancel_failed", "bill.issue_failed"]);

/** Settings → ETRACS (administrators): connection status, item accounts, recent payment events. */
export function AdminEtracsSettings() {
    const [settings, setSettings] = useState<EtracsSettings | null>(null);
    const [syncing, setSyncing] = useState(false);

    const load = () =>
        getEtracsSettings().then((r) => {
            if (r.error) toast.error(r.error);
            else setSettings(r.settings ?? null);
        });
    useEffect(() => {
        load();
    }, []);

    if (!settings) {
        return (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading…
            </p>
        );
    }

    const sync = async () => {
        setSyncing(true);
        try {
            const r = await runEtracsSyncNow();
            if (r.error) toast.error(r.error);
            else {
                const applied = Object.entries(r.counts ?? {}).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(", ");
                toast.success(`Synced. ${applied || "No new events"}; ${r.reissued} order(s) reissued.`);
                if (r.failed?.length) toast.warning(`${r.failed.length} order(s) could not be reissued: ${r.failed[0].error}`);
                load();
            }
        } finally {
            setSyncing(false);
        }
    };

    const flag = (ok: boolean, label: string) => (
        <li className="flex items-center gap-2">
            {ok ? <Check className="size-4 text-emerald-600" /> : <X className="size-4 text-muted-foreground" />}
            <span className={ok ? "" : "text-muted-foreground"}>{label}</span>
        </li>
    );

    return (
        <div className="space-y-8">
            <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                    Payment provider:
                    <Badge variant={settings.provider === "etracs" ? "default" : "secondary"}>
                        {settings.provider === "etracs" ? "ETRACS (orders of payment)" : "Manual (staff capture the OR)"}
                    </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                    Set by <code>PAYMENT_PROVIDER</code> on the server. With ETRACS, approving a transaction issues an order of payment whose barcode
                    the collector scans; the receipt comes back here by itself.
                </p>
                <ul className="grid gap-1 text-sm sm:grid-cols-2">
                    {flag(settings.configured.gateway, "Gateway connection (GATEWAY_URL, client id and secret)")}
                    {flag(settings.configured.orderType, "Payment order type (below, or ETRACS_PAYMENTORDER_TYPE)")}
                    {flag(settings.configured.webhookSecret, "Webhook signing secret (GATEWAY_WEBHOOK_SECRET)")}
                    {flag(settings.configured.syncToken, "Catch-up sync every few minutes (ETRACS_SYNC_TOKEN)")}
                </ul>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                    <span>
                        Last catch-up: {settings.lastSync ? new Date(settings.lastSync.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "never"}
                    </span>
                    <Button size="sm" variant="outline" onClick={sync} disabled={syncing || settings.provider !== "etracs"}>
                        {syncing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Sync now
                    </Button>
                </div>
            </div>

            <AdminEtracsMapping settings={settings} onChanged={load} />

            <div className="space-y-3">
                <h3 className="text-sm font-medium">ETRACS item accounts</h3>
                <p className="text-sm text-muted-foreground">Where each amount of a transfer tax goes in ETRACS. All three may be the same account.</p>
                <div className="divide-y rounded-lg border">
                    {settings.accounts.map((a) => (
                        <AccountRow key={a.key} account={a} onSaved={load} />
                    ))}
                </div>
            </div>

            <div className="space-y-3">
                <h3 className="text-sm font-medium">Recent payment events</h3>
                {settings.events.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None yet.</p>
                ) : (
                    <ul className="divide-y rounded-lg border text-sm">
                        {settings.events.map((e) => (
                            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                                <span className="w-36 shrink-0 text-muted-foreground">
                                    {new Date(e.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                                </span>
                                <span className="font-mono text-xs">{e.controlNumber ?? "—"}</span>
                                <Badge variant={REVIEW.has(e.action) ? "destructive" : "secondary"}>{ACTION_LABEL[e.action] ?? e.action}</Badge>
                                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={JSON.stringify(e.data)}>
                                    {summary(e.data)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

function summary(data: unknown): string {
    if (!data || typeof data !== "object") return "";
    const d = data as Record<string, unknown>;
    return [
        d.orNumber && `OR ${d.orNumber}`,
        d.barcode && String(d.barcode),
        d.amount !== undefined && `₱${Number(d.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        d.shortfall !== undefined && `short ₱${Number(d.shortfall).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
        d.error && String(d.error),
        d.note && String(d.note),
    ]
        .filter(Boolean)
        .join(" · ");
}

function AccountRow({ account, onSaved }: { account: EtracsAccountRow; onSaved: () => void }) {
    const [code, setCode] = useState(account.itemCode ?? "");
    const [saving, setSaving] = useState(false);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<{ code: string; title: string; fund: { title: string | null } }[] | null>(null);

    const save = async (value = code) => {
        setSaving(true);
        try {
            const r = await saveEtracsAccount(account.key, value);
            if (r.error) toast.error(r.error);
            else {
                toast.success(value ? `${account.label}: ${value}${r.title ? ` (${r.title})` : ""}` : `${account.label} cleared`);
                if (r.warning) toast.warning(r.warning);
                setResults(null);
                onSaved();
            }
        } finally {
            setSaving(false);
        }
    };

    const search = async () => {
        const r = await searchEtracsItemAccounts(query);
        if (r.error) toast.error(r.error);
        else setResults(r.results ?? []);
    };

    return (
        <div className="space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <span className="w-44 text-sm font-medium">{account.label}</span>
                <Input className="h-9 w-40 font-mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Item code" />
                <Button size="sm" onClick={() => save()} disabled={saving || code.trim() === (account.itemCode ?? "")}>
                    {saving && <Loader2 className="animate-spin" />} Save
                </Button>
                <span className="text-xs text-muted-foreground">
                    {account.source === "none" ? "Not set" : account.title ?? (account.source === "env" ? "From the server environment" : "")}
                </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:pl-46">
                <Input
                    className="h-8 w-56"
                    placeholder="Search ETRACS accounts…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && search()}
                />
                <Button size="sm" variant="ghost" onClick={search} disabled={query.trim().length < 2}>
                    <Search /> Search
                </Button>
            </div>
            {results && (
                <ul className="max-h-48 overflow-y-auto rounded-md border text-sm sm:ml-46">
                    {results.length === 0 && <li className="px-3 py-2 text-muted-foreground">No accounts found.</li>}
                    {results.map((r) => (
                        <li key={r.code}>
                            <button type="button" className="flex w-full gap-3 px-3 py-1.5 text-left hover:bg-muted" onClick={() => { setCode(r.code); save(r.code); }}>
                                <span className="font-mono">{r.code}</span>
                                <span className="flex-1 truncate">{r.title}</span>
                                <span className="text-xs text-muted-foreground">{r.fund.title}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
