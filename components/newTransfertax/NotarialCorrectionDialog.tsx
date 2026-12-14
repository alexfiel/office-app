"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, History, Loader2, Save } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    correctNotarialDocument,
    getNotarialCorrectionContext,
    previewNotarialDateChange,
    type CorrectionContext,
    type DateImpact,
} from "@/lib/actions/notarial-correction-actions";
import {
    correctionError,
    diffNotarialFields,
    formatDocumentNumber,
    parseDocumentNumber,
    type DocumentNumberParts,
    type NotarialFields,
} from "@/lib/notarial-document";
import { toDateKey } from "@/lib/working-days";

const peso = (n: number) => `₱${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDay = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return y ? new Date(y, m - 1, d).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : key;
};

interface Props {
    notarialId: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/** Correct clerical errors (misread numbers, names, dates) in a notarial document's details. */
export function NotarialCorrectionDialog({ notarialId, open, onOpenChange, onSaved }: Props) {
    const [context, setContext] = useState<CorrectionContext | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const [documentName, setDocumentName] = useState("");
    const [documentType, setDocumentType] = useState("");
    const [parts, setParts] = useState<DocumentNumberParts>({ docNo: "", pageNo: "", bookNo: "", caseNo: "" });
    const [notarialDate, setNotarialDate] = useState("");
    const [notarizedBy, setNotarizedBy] = useState("");
    const [reason, setReason] = useState("");

    const [impacts, setImpacts] = useState<DateImpact[] | null>(null);
    const [previewing, setPreviewing] = useState(false);

    const reset = (fields: NotarialFields) => {
        setDocumentName(fields.documentName);
        setDocumentType(fields.documentType);
        setParts(parseDocumentNumber(fields.documentNumber));
        setNotarialDate(fields.notarialDate);
        setNotarizedBy(fields.notarizedBy);
        setReason("");
        setImpacts(null);
    };

    useEffect(() => {
        if (!open || !notarialId) return;
        let active = true;
        setLoading(true);
        setContext(null);
        getNotarialCorrectionContext(notarialId)
            .then((res) => {
                if (!active) return;
                if (res.error || !res.context) {
                    toast.error(res.error || "Could not load the document.");
                    onOpenChange(false);
                    return;
                }
                setContext(res.context);
                reset(res.context.fields);
            })
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, notarialId]);

    const proposed: NotarialFields = {
        documentName,
        documentType,
        documentNumber: formatDocumentNumber(documentType, parts),
        notarialDate,
        notarizedBy,
    };
    const before = context?.fields;
    const changes = useMemo(() => (before ? diffNotarialFields(before, proposed) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [before, documentName, documentType, parts, notarialDate, notarizedBy]);
    const changed = (field: keyof NotarialFields) => changes.find((c) => c.field === field);
    const error = before ? correctionError(before, proposed, reason, toDateKey(new Date())) : "Loading…";
    const dateChanged = !!changed("notarialDate");

    // Show what a corrected notarial date does to the amounts before saving.
    useEffect(() => {
        if (!notarialId || !dateChanged || !/^\d{4}-\d{2}-\d{2}$/.test(notarialDate)) {
            setImpacts(null);
            return;
        }
        let active = true;
        setPreviewing(true);
        const timer = setTimeout(() => {
            previewNotarialDateChange(notarialId, notarialDate)
                .then((res) => active && setImpacts(res.impacts ?? null))
                .finally(() => active && setPreviewing(false));
        }, 400);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [notarialId, notarialDate, dateChanged]);

    const handleSave = async () => {
        if (!notarialId || error) return;
        setSaving(true);
        try {
            const res = await correctNotarialDocument(notarialId, proposed, reason);
            if (res.error) {
                toast.error(res.error);
                return;
            }
            const parts = [`Corrected: ${res.changed?.join(", ")}.`];
            if (res.recomputed?.length) parts.push(`Recomputed ${res.recomputed.join(", ")}.`);
            if (res.reapproval?.length) parts.push(`${res.reapproval.join(", ")} needs re-approval.`);
            toast.success(parts.join(" "));
            onSaved();
            onOpenChange(false);
        } catch {
            toast.error("Failed to save the correction.");
        } finally {
            setSaving(false);
        }
    };

    const was = (field: keyof NotarialFields, format: (v: string) => string = (v) => v) => {
        const c = changed(field);
        return c ? <p className="text-xs text-amber-700 dark:text-amber-400">Was: {format(c.oldValue) || "(blank)"}</p> : null;
    };
    const setPart = (key: keyof DocumentNumberParts) => (e: React.ChangeEvent<HTMLInputElement>) =>
        setParts((p) => ({ ...p, [key]: e.target.value }));

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[720px] max-h-[90vh] flex flex-col p-0 overflow-hidden">
                <DialogHeader className="p-6 border-b">
                    <DialogTitle>Correct document details</DialogTitle>
                    <DialogDescription>
                        Fix details that were misread or mistyped from the notarial document. Every change is recorded with your name and reason.
                    </DialogDescription>
                </DialogHeader>

                {loading || !context ? (
                    <div className="flex items-center justify-center gap-2 p-12 text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" /> Loading document…
                    </div>
                ) : (
                    <div className="flex-1 overflow-y-auto p-6 space-y-6">
                        {!context.canCorrect && (
                            <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                                Only the person who created this computation, or an administrator, can correct its notarial document.
                            </p>
                        )}
                        {context.paidKeepsAmount && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/30">
                                Administrator override: a transaction on this document is paid. You can correct the notarial date, but paid
                                transactions keep the amount on their receipt.
                            </p>
                        )}
                        {context.transactions.length > 0 && (
                            <p className="text-sm text-muted-foreground">
                                Used by{" "}
                                {context.transactions.map((t, i) => (
                                    <span key={t.id}>
                                        {i > 0 && ", "}
                                        <span className="font-mono text-foreground">{t.controlNumber}</span> ({t.status})
                                    </span>
                                ))}
                                .
                            </p>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="nc-name">Document title</Label>
                                <Input id="nc-name" value={documentName} onChange={(e) => setDocumentName(e.target.value)} />
                                {was("documentName")}
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="nc-type">Document type</Label>
                                <Select value={documentType} onValueChange={setDocumentType}>
                                    <SelectTrigger id="nc-type" className="w-full">
                                        <SelectValue placeholder="Select type" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="Notarial">Notarial Document</SelectItem>
                                        <SelectItem value="Court">Court Document</SelectItem>
                                        <SelectItem value="Embassy">Embassy Document</SelectItem>
                                        <SelectItem value="Other">Other Document</SelectItem>
                                    </SelectContent>
                                </Select>
                                {was("documentType")}
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="nc-date">Notarial date</Label>
                                <Input
                                    id="nc-date"
                                    type="date"
                                    value={notarialDate}
                                    max={toDateKey(new Date())}
                                    disabled={context.dateLocked}
                                    onChange={(e) => setNotarialDate(e.target.value)}
                                />
                                {context.dateLocked ? (
                                    <p className="text-xs text-muted-foreground">Locked: a transaction on this document is paid. Only an administrator can correct the date.</p>
                                ) : (
                                    was("notarialDate", formatDay)
                                )}
                            </div>

                            {documentType === "Court" ? (
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="nc-case">Case No.</Label>
                                    <Input id="nc-case" value={parts.caseNo} onChange={setPart("caseNo")} />
                                </div>
                            ) : (
                                <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nc-doc">Doc No.</Label>
                                        <Input id="nc-doc" value={parts.docNo} onChange={setPart("docNo")} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nc-page">Page No.</Label>
                                        <Input id="nc-page" value={parts.pageNo} onChange={setPart("pageNo")} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="nc-book">Book No.</Label>
                                        <Input id="nc-book" value={parts.bookNo} onChange={setPart("bookNo")} />
                                    </div>
                                </div>
                            )}
                            <div className="sm:col-span-2 -mt-2">{was("documentNumber")}</div>

                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="nc-notary">Notarized by (Notary Public)</Label>
                                <Input id="nc-notary" value={notarizedBy} onChange={(e) => setNotarizedBy(e.target.value)} />
                                {was("notarizedBy")}
                            </div>
                        </div>

                        {dateChanged && (
                            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-4 space-y-3 dark:border-amber-900 dark:bg-amber-950/30">
                                <div className="flex items-start gap-2 text-sm">
                                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                                    <p>
                                        The notarial date starts the 60-day deadline, so the amounts change. Unpaid transactions are recomputed as of
                                        their original computation date; approved ones go back for re-approval.
                                    </p>
                                </div>
                                {previewing || !impacts ? (
                                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="size-3.5 animate-spin" /> Computing the effect…
                                    </p>
                                ) : (
                                    <table className="w-full text-sm">
                                        <thead className="text-left text-xs text-muted-foreground">
                                            <tr>
                                                <th className="py-1 font-medium">Control No.</th>
                                                <th className="py-1 font-medium text-right">Amount due</th>
                                                <th className="py-1 font-medium text-right">Valid until</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {impacts.map((i) => (
                                                <tr key={i.controlNumber} className="border-t border-amber-200/70 dark:border-amber-900">
                                                    <td className="py-1.5">
                                                        <span className="font-mono">{i.controlNumber}</span>
                                                        {i.effect !== "recompute" && <span className="ml-2 text-xs text-muted-foreground">{i.effect}</span>}
                                                    </td>
                                                    <td className="py-1.5 text-right tabular-nums">
                                                        {i.oldTotal === i.newTotal ? peso(i.newTotal) : <>{peso(i.oldTotal)} → <strong>{peso(i.newTotal)}</strong></>}
                                                    </td>
                                                    <td className="py-1.5 text-right">
                                                        {i.oldValidity === i.newValidity ? i.newValidity : <>{i.oldValidity} → <strong>{i.newValidity}</strong></>}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="nc-reason">Reason for the correction *</Label>
                            <Textarea
                                id="nc-reason"
                                rows={3}
                                placeholder="e.g. Doc No. was misread from the scanned copy; the original shows Doc No. 46."
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                            />
                        </div>

                        {context.history.length > 0 && (
                            <details className="rounded-lg border p-4">
                                <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                                    <History className="size-4" /> Earlier corrections ({context.history.length})
                                </summary>
                                <ul className="mt-3 space-y-3 text-sm">
                                    {context.history.map((h) => (
                                        <li key={h.id} className="border-t pt-3 first:border-t-0 first:pt-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Badge variant="secondary">{h.field}</Badge>
                                                <span className="text-muted-foreground">
                                                    {new Date(h.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · {h.correctedByName}
                                                </span>
                                            </div>
                                            <p className="mt-1">
                                                <span className="line-through text-muted-foreground">{h.oldValue || "(blank)"}</span> → {h.newValue}
                                            </p>
                                            <p className="text-muted-foreground">{h.reason}</p>
                                        </li>
                                    ))}
                                </ul>
                            </details>
                        )}
                    </div>
                )}

                <DialogFooter className="p-6 border-t items-center gap-3 sm:justify-between">
                    <p className="text-xs text-muted-foreground">
                        {changes.length > 0 ? `${changes.length} change${changes.length > 1 ? "s" : ""}` : "No changes yet"}
                        {error && changes.length > 0 ? ` · ${error}` : ""}
                    </p>
                    <div className="flex gap-2">
                        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button onClick={handleSave} disabled={!!error || saving || loading || !context?.canCorrect}>
                            {saving ? <Loader2 className="animate-spin" /> : <Save />} Save correction
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
