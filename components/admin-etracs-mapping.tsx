"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, Check, Loader2, PlugZap, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
    listEtracsOrderTypes,
    saveEtracsConfig,
    testEtracsConnection,
    type EtracsSettings,
} from "@/lib/actions/etracs-actions";

type Source = "settings" | "env" | "none";

/**
 * Settings → ETRACS payments: how newTransferTax maps to ETRACS (item accounts, payment order type,
 * barcode connection), whether orders can be issued yet, and a live test of the gateway.
 */
export function AdminEtracsMapping({ settings, onChanged }: { settings: EtracsSettings; onChanged: () => void }) {
    const { config, readiness } = settings;
    const rows: { from: string; to: string | null; detail?: string | null; source: Source; optional?: boolean }[] = [
        ...settings.accounts.map((a) => ({ from: a.label, to: a.itemCode, detail: a.title, source: a.source })),
        { from: "Payment order type", to: config.orderType, detail: config.orderTypeTitle, source: config.source.orderType },
        { from: "Barcode connection", to: config.connection, source: config.source.connection, optional: true },
    ];

    return (
        <div className="space-y-6">
            <div className="space-y-3">
                <h3 className="text-sm font-medium">newTransferTax → ETRACS</h3>
                <ul className="divide-y rounded-lg border text-sm">
                    {rows.map((r) => (
                        <li key={r.from} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                            <span className="w-44 shrink-0 font-medium">{r.from}</span>
                            <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                            {r.to ? (
                                <span className="font-mono">{r.to}</span>
                            ) : r.optional ? (
                                <span className="text-muted-foreground">Gateway default</span>
                            ) : (
                                <span className="font-medium text-destructive">Not set</span>
                            )}
                            {r.detail && <span className="min-w-0 flex-1 truncate text-muted-foreground">{r.detail}</span>}
                            {r.source === "env" && <span className="text-xs text-muted-foreground">from the server environment</span>}
                        </li>
                    ))}
                </ul>
                {readiness.ready ? (
                    <p className="flex items-center gap-2 text-sm text-emerald-700">
                        <Check className="size-4" /> Ready to switch on ETRACS
                        {settings.provider === "etracs" ? " (switched on)." : " (set PAYMENT_PROVIDER=etracs on the server)."}
                    </p>
                ) : (
                    <p className="flex items-center gap-2 text-sm text-destructive">
                        <X className="size-4" /> Not ready: {readiness.missing.join(", ")}.
                    </p>
                )}
                <TestConnection />
            </div>

            <OrderTypeField current={config.orderType} onSaved={onChanged} />
            <ConnectionField current={config.source.connection === "settings" ? config.connection : null} fallback={config.source.connection === "env" ? config.connection : null} onSaved={onChanged} />
        </div>
    );
}

async function save(key: "PAYMENT_ORDER_TYPE" | "CONNECTION", value: string, label: string, onSaved: () => void) {
    const r = await saveEtracsConfig(key, value);
    if (r.error) {
        toast.error(r.error);
        return false;
    }
    toast.success(value.trim() ? `${label}: ${value.trim()}${r.title ? ` (${r.title})` : ""}` : `${label} cleared`);
    if (r.warning) toast.warning(r.warning);
    onSaved();
    return true;
}

function OrderTypeField({ current, onSaved }: { current: string | null; onSaved: () => void }) {
    const [types, setTypes] = useState<{ id: string; title: string }[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [value, setValue] = useState(current ?? "");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        listEtracsOrderTypes().then((r) => {
            if (r.error) setLoadError(r.error);
            else setTypes(r.types ?? []);
        });
    }, []);
    useEffect(() => setValue(current ?? ""), [current]);

    const submit = async () => {
        setSaving(true);
        try {
            await save("PAYMENT_ORDER_TYPE", value, "Payment order type", onSaved);
        } finally {
            setSaving(false);
        }
    };

    const listed = types?.some((t) => t.id === current);
    return (
        <div className="space-y-2">
            <h3 className="text-sm font-medium">Payment order type</h3>
            <p className="text-sm text-muted-foreground">The ETRACS payment order type used for transfer tax orders.</p>
            <div className="flex flex-wrap items-center gap-2">
                {types && types.length > 0 ? (
                    <NativeSelect className="w-80" value={value} onChange={(e) => setValue(e.target.value)}>
                        <NativeSelectOption value="">Not set</NativeSelectOption>
                        {current && !listed && <NativeSelectOption value={current}>{current} (not allowed for this app)</NativeSelectOption>}
                        {types.map((t) => (
                            <NativeSelectOption key={t.id} value={t.id}>
                                {t.title} ({t.id})
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                ) : types || loadError ? (
                    <Input className="h-9 w-80 font-mono" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Payment order type id" />
                ) : (
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" /> Loading types…
                    </span>
                )}
                <Button size="sm" onClick={submit} disabled={saving || value.trim() === (current ?? "")}>
                    {saving && <Loader2 className="animate-spin" />} Save
                </Button>
            </div>
            {loadError && <p className="text-xs text-muted-foreground">Could not list the types ({loadError}); enter the id by hand.</p>}
            {types && types.length === 0 && <p className="text-xs text-muted-foreground">The gateway allows no payment order types for this app yet.</p>}
        </div>
    );
}

function ConnectionField({ current, fallback, onSaved }: { current: string | null; fallback: string | null; onSaved: () => void }) {
    const [value, setValue] = useState(current ?? "");
    const [saving, setSaving] = useState(false);
    useEffect(() => setValue(current ?? ""), [current]);

    const submit = async () => {
        setSaving(true);
        try {
            await save("CONNECTION", value, "Barcode connection", onSaved);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-2">
            <h3 className="text-sm font-medium">Barcode connection</h3>
            <p className="text-sm text-muted-foreground">Leave empty to use the first connection the gateway allows for this app.</p>
            <div className="flex flex-wrap items-center gap-2">
                <Input className="h-9 w-80 font-mono" value={value} onChange={(e) => setValue(e.target.value)} placeholder={fallback ?? "Gateway default"} />
                <Button size="sm" onClick={submit} disabled={saving || value.trim() === (current ?? "")}>
                    {saving && <Loader2 className="animate-spin" />} Save
                </Button>
            </div>
        </div>
    );
}

function TestConnection() {
    const [running, setRunning] = useState(false);
    const [checks, setChecks] = useState<{ label: string; ok: boolean; detail?: string }[] | null>(null);

    const run = async () => {
        setRunning(true);
        try {
            const r = await testEtracsConnection();
            if (r.error) toast.error(r.error);
            else setChecks(r.checks ?? []);
        } finally {
            setRunning(false);
        }
    };

    return (
        <div className="space-y-2">
            <Button size="sm" variant="outline" onClick={run} disabled={running}>
                {running ? <Loader2 className="animate-spin" /> : <PlugZap />} Test connection
            </Button>
            {checks && (
                <ul className="space-y-1 text-sm">
                    {checks.map((c) => (
                        <li key={c.label} className="flex items-start gap-2">
                            {c.ok ? <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 size-4 shrink-0 text-destructive" />}
                            <span>
                                {c.label}
                                {c.detail && <span className="text-muted-foreground"> — {c.detail}</span>}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
