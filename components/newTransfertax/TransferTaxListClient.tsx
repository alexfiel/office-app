"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { deleteTransferTax, recomputeTransferTax, getPaginatedTransferTaxes, updateNotarialDocumentAttachment, voidTransferTaxTransaction, requestTransactionOverride } from "@/lib/actions/transfertax-actions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { uploadFile } from "@/lib/upload/upload-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Trash2, Edit, FileText, RefreshCw, ChevronLeft, ChevronRight, Search, Paperclip, Loader2, Receipt, Ban, ShieldCheck, MoreHorizontal, Plus, X, FilePenLine, Barcode, ScanSearch } from "lucide-react";
import { checkEtracsPayment, issueOrderOfPayment } from "@/lib/actions/etracs-actions";
import { paymentNote } from "@/lib/transfer-tax-billing";
import { toast } from "sonner";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { format } from "date-fns";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatPeso } from "@/lib/format";
import {
    STATUS_FILTERS,
    STATUS_LABEL,
    isExpired,
    isMaxInterest,
    primaryAction,
    rowPermissions,
    statusOf,
    transfereeSummary,
    type TaxStatus,
} from "@/lib/transfer-tax-row";
import { PageHeader, PageShell } from "@/components/page-shell";
import { TransferTaxListTabs } from "@/components/transfer-tax-list-tabs";
import { TransferTaxEditDialog } from "./TransferTaxEditDialog";
import { NotarialCorrectionDialog } from "./NotarialCorrectionDialog";
import { TransferTaxPaymentDialog } from "./TransferTaxPaymentDialog";
import { TransferTaxApprovalDialog } from "./TransferTaxApprovalDialog";

export function TransferTaxListClient({ user, paymentProvider = "manual" }: { user: any; paymentProvider?: "etracs" | "manual" }) {
    const router = useRouter();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const [taxes, setTaxes] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteId, setDeleteId] = useState<string | null>(null);
    const [isVoiding, setIsVoiding] = useState(false);
    const [voidId, setVoidId] = useState<string | null>(null);
    const [recomputingId, setRecomputingId] = useState<string | null>(null);
    const [isRecomputingId, setIsRecomputingId] = useState<string | null>(null);
    const [editingTax, setEditingTax] = useState<any | null>(null);
    const [correctingNotarialId, setCorrectingNotarialId] = useState<string | null>(null);
    const [paymentTax, setPaymentTax] = useState<any | null>(null);
    const [approvingTax, setApprovingTax] = useState<any | null>(null);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [searchQuery, setSearchQuery] = useState("");
    
    // Pagination state
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const ITEMS_PER_PAGE = 10;
    const [totalItems, setTotalItems] = useState(0);

    // Upload state
    const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const uploadTargetRef = useRef<string | null>(null);

    const [overrideAction, setOverrideAction] = useState<{ taxId: string; actionType: string } | null>(null);
    const [overrideReason, setOverrideReason] = useState("");
    const [isSubmittingOverride, setIsSubmittingOverride] = useState(false);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, notarialId: string) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (file.type !== "application/pdf") {
            toast.error("Please upload a valid PDF document.");
            return;
        }

        setUploadingDocId(notarialId);
        try {
            const formData = new FormData();
            formData.append("file", file);
            
            const uploadResult = await uploadFile(formData);
            if (uploadResult?.url) {
                const res = await updateNotarialDocumentAttachment(notarialId, uploadResult.url);
                if (res.success) {
                    toast.success("Attachment successfully uploaded and linked!");
                    loadTaxes(); // refresh the list
                } else {
                    toast.error("Failed to link attachment to document.");
                }
            } else {
                toast.error("Upload failed: No URL returned.");
            }
        } catch (err) {
            console.error(err);
            toast.error("An error occurred during upload.");
        } finally {
            setUploadingDocId(null);
            e.target.value = ""; // reset input
        }
    };

    const handleOverrideSubmit = async () => {
        if (!overrideAction || !overrideReason.trim()) return;
        setIsSubmittingOverride(true);
        try {
            const res = await requestTransactionOverride(
                overrideAction.taxId,
                "NewTransferTax",
                overrideAction.actionType,
                overrideReason
            );
            if (res.error) {
                toast.error(res.error);
            } else {
                toast.success(`Override request for ${overrideAction.actionType} submitted to administrators.`);
                setOverrideAction(null);
                setOverrideReason("");
            }
        } catch (error) {
            toast.error("Failed to submit override request.");
        } finally {
            setIsSubmittingOverride(false);
        }
    };

    const loadTaxes = async () => {
        setIsLoading(true);
        try {
            const res = await getPaginatedTransferTaxes(currentPage, ITEMS_PER_PAGE, searchQuery, statusFilter);
            if (res.error) {
                toast.error(res.error);
            } else {
                setTaxes(res.taxes || []);
                setTotalPages(res.totalPages || 1);
                setTotalItems(res.total || 0);
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to load transfer taxes.");
        } finally {
            setIsLoading(false);
        }
    };

    const hasApprovedOverride = (tax: any, action: string) => {
        return tax.approvedOverrides?.some((o: any) => o.actionType === action && o.actionupdate !== "done") || false;
    };

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            if (currentPage !== 1) {
                setCurrentPage(1); // Setting currentPage triggers the other useEffect to loadTaxes
            } else {
                loadTaxes();
            }
        }, 500);
        return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchQuery]);

    useEffect(() => {
        if (currentPage !== 1) {
            setCurrentPage(1);
        } else {
            loadTaxes();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [statusFilter]);

    useEffect(() => {
        loadTaxes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentPage]);

    const handleViewComputation = async (tax: any) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const validityDate = new Date(tax.t_validity);
        
        if (tax.t_status?.toLowerCase() !== "paid" && today > validityDate) {
            setIsRecomputingId(tax.id);
            try {
                const res = await recomputeTransferTax(tax.id);
                if (res.error) {
                    toast.error(res.error);
                } else {
                    toast.success("Computation automatically updated based on current date.");
                }
            } catch (error) {
                console.error("Error recomputing", error);
            } finally {
                setIsRecomputingId(null);
            }
        }
        
        router.push(`/newTransferTax/summary/${tax.t_NotarialId}`);
    };

    const handleDelete = async () => {
        if (!deleteId) return;
        setIsDeleting(true);
        try {
            const res = await deleteTransferTax(deleteId);
            if (res.error) {
                toast.error(res.error);
            } else {
                toast.success("Transaction deleted successfully. Real property owners have been reverted.");
                // Reload everything
                setCurrentPage(1);
                loadTaxes();
            }
        } catch (error) {
            toast.error("Failed to delete transaction.");
        } finally {
            setIsDeleting(false);
            setDeleteId(null);
        }
    };

    const handleVoid = async () => {
        if (!voidId) return;
        setIsVoiding(true);
        try {
            const res = await voidTransferTaxTransaction(voidId);
            if (res.error) {
                toast.error(res.error);
            } else {
                toast.success("Transaction voided successfully. Real property owners have been reverted.");
                loadTaxes();
            }
        } catch (error) {
            toast.error("Failed to void transaction.");
        } finally {
            setIsVoiding(false);
            setVoidId(null);
        }
    };

    // ETRACS: ask about the order now, or issue (reissue) the order of payment.
    const [etracsBusyId, setEtracsBusyId] = useState<string | null>(null);
    const runEtracs = async (id: string, kind: "check" | "issue") => {
        setEtracsBusyId(id);
        try {
            const res = kind === "check" ? await checkEtracsPayment(id) : await issueOrderOfPayment(id);
            if (res.error) toast.error(res.error);
            else {
                toast.success(res.message);
                loadTaxes();
            }
        } catch {
            toast.error("Could not reach ETRACS.");
        } finally {
            setEtracsBusyId(null);
        }
    };
    const latestBill = (tax: any) => tax.bills?.[0] ?? null;
    const etracs = paymentProvider === "etracs";
    // With ETRACS, receipts come from the cashier's system; manual capture is the administrator's fallback.
    const canCapture = !etracs || user.role === "ADMIN";

    const paymentLine = (tax: any) => {
        const note = paymentNote(latestBill(tax), tax.t_status, paymentProvider);
        if (!note) return null;
        return (
            <div
                className={cn(
                    "mt-1 text-xs",
                    note.tone === "warn" && "text-amber-700 dark:text-amber-400",
                    note.tone === "ok" && "text-emerald-700 dark:text-emerald-400",
                    note.tone === "info" && "text-muted-foreground"
                )}
                title={note.detail}
            >
                {note.label}
                {note.detail && note.tone === "info" && <span className="ml-1 font-mono">{note.detail}</span>}
            </div>
        );
    };

    const handleRecompute = async (id: string) => {
        setRecomputingId(id);
        try {
            const res = await recomputeTransferTax(id);
            if (res.error) {
                toast.error(res.error);
            } else {
                toast.success("Transaction recomputed successfully! Penalties and dates updated.");
                if (res.warning) toast.warning(res.warning);
                loadTaxes();
            }
        } catch (error) {
            toast.error("Failed to recompute transaction.");
        } finally {
            setRecomputingId(null);
        }
    };

    // Removed hardcoded user

    // Non-admins need an approved override before editing, voiding or deleting.
    const guarded = (tax: any, action: "EDIT" | "VOID" | "DELETE", run: () => void) => {
        if (user.role !== "ADMIN" && !hasApprovedOverride(tax, action)) {
            setOverrideAction({ taxId: tax.id, actionType: action });
        } else {
            run();
        }
    };

    const openAttachment = (tax: any) => {
        if (tax.notarialDocument?.document_url) {
            window.open(tax.notarialDocument.document_url, "_blank");
        } else {
            uploadTargetRef.current = tax.t_NotarialId;
            fileInputRef.current?.click();
        }
    };

    const canApprove = user?.role === "APPROVER" || user?.role === "ADMIN";

    const primaryButton = (tax: any, className?: string) => {
        const status = statusOf(tax.t_status);
        const action = primaryAction(status);
        if (action === "pay" && !canCapture) {
            const pending = latestBill(tax)?.status === "PENDING";
            return (
                <Button size="sm" variant="outline" className={className} disabled={etracsBusyId === tax.id} onClick={() => runEtracs(tax.id, pending ? "check" : "issue")}>
                    {etracsBusyId === tax.id ? <Loader2 className="animate-spin" /> : pending ? <ScanSearch /> : <Barcode />} {pending ? "Check ETRACS" : "Issue order"}
                </Button>
            );
        }
        if (action === "pay") {
            return (
                <Button size="sm" className={className} onClick={() => setPaymentTax(tax)}>
                    <Receipt /> Record payment
                </Button>
            );
        }
        if (action === "review") {
            return (
                <Button size="sm" variant="outline" className={className} onClick={() => setApprovingTax(tax)}>
                    <ShieldCheck /> {canApprove ? "Review" : "Details"}
                </Button>
            );
        }
        return (
            <Button size="sm" variant="outline" className={className} onClick={() => handleViewComputation(tax)} disabled={isRecomputingId === tax.id}>
                {isRecomputingId === tax.id ? <Loader2 className="animate-spin" /> : <FileText />} Open
            </Button>
        );
    };

    const rowMenu = (tax: any) => {
        const status = statusOf(tax.t_status);
        const can = rowPermissions(status);
        const hasFile = !!tax.notarialDocument?.document_url;
        return (
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-9 shrink-0" aria-label={`More actions for ${tax.t_controlNumber}`}>
                        {uploadingDocId === tax.t_NotarialId || recomputingId === tax.id || etracsBusyId === tax.id ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuItem onClick={() => handleViewComputation(tax)}>
                        <FileText /> Open computation
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setApprovingTax(tax)}>
                        <ShieldCheck /> {canApprove ? "Review & approve" : "Assessment details"}
                    </DropdownMenuItem>
                    {can.pay && etracs && (
                        <DropdownMenuItem onClick={() => runEtracs(tax.id, "issue")} disabled={etracsBusyId === tax.id || latestBill(tax)?.status === "PENDING"}>
                            <Barcode /> Issue order of payment
                        </DropdownMenuItem>
                    )}
                    {latestBill(tax)?.externalRef && (
                        <DropdownMenuItem onClick={() => runEtracs(tax.id, "check")} disabled={etracsBusyId === tax.id}>
                            <ScanSearch /> Check ETRACS
                        </DropdownMenuItem>
                    )}
                    {can.pay && canCapture && (
                        <DropdownMenuItem onClick={() => setPaymentTax(tax)}>
                            <Receipt /> {etracs ? "Record payment manually" : "Record payment"}
                        </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => openAttachment(tax)} disabled={uploadingDocId === tax.t_NotarialId}>
                        <Paperclip /> {hasFile ? "View attachment" : "Upload attachment (PDF)"}
                    </DropdownMenuItem>
                    {/* The computation's creator corrects its document; admins can override. The server checks too. */}
                    <DropdownMenuItem
                        onClick={() => setCorrectingNotarialId(tax.t_NotarialId)}
                        disabled={!tax.t_NotarialId || !(user.role === "ADMIN" || tax.t_userId === user.id || tax.notarialDocument?.userId === user.id)}
                    >
                        <FilePenLine /> Correct document details
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleRecompute(tax.id)} disabled={!can.recompute || recomputingId === tax.id}>
                        <RefreshCw /> Recompute penalties
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => guarded(tax, "EDIT", () => setEditingTax(tax))} disabled={!can.edit}>
                        <Edit /> Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => guarded(tax, "VOID", () => setVoidId(tax.id))} disabled={!can.void}>
                        <Ban /> Void
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onClick={() => guarded(tax, "DELETE", () => setDeleteId(tax.id))} disabled={!can.delete}>
                        <Trash2 /> Delete
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        );
    };

    const validUntil = (tax: any) => {
        const status = statusOf(tax.t_status);
        if (isMaxInterest(tax.t_validity)) return <span>Max interest</span>;
        const expired = status !== "paid" && status !== "voided" && isExpired(tax.t_validity);
        return (
            <span className={cn(expired && "text-amber-700 dark:text-amber-400")}>
                {format(new Date(tax.t_validity), "MMM d, yyyy")}
                {expired && " · expired"}
            </span>
        );
    };

    const from = taxes.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0;
    const to = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);

    return (
        <PageShell user={user}>
            <PageHeader
                title="Transactions"
                description="Review, approve and record payment for computed transfer tax."
                actions={
                    <Button onClick={() => router.push("/newTransferTax")} className="hidden sm:inline-flex">
                        <Plus /> New computation
                    </Button>
                }
            />
            <TransferTaxListTabs />

            <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => uploadTargetRef.current && handleFileUpload(e, uploadTargetRef.current)}
            />

            {/* Toolbar: sticks under the header while scrolling on phones */}
            <div className="sticky top-14 z-10 -mx-4 space-y-3 border-b bg-background/95 px-4 pb-3 pt-1 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:pt-0 sm:backdrop-blur-none">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="search"
                        inputMode="search"
                        placeholder="Search control no., name, amount…"
                        className="h-10 pl-9 pr-9"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search transactions"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="Clear search"
                        >
                            <X className="size-4" />
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-3">
                    <div role="tablist" aria-label="Filter by status" className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
                        {STATUS_FILTERS.map((f) => (
                            <button
                                key={f.value}
                                role="tab"
                                aria-selected={statusFilter === f.value}
                                onClick={() => setStatusFilter(f.value)}
                                className={cn(
                                    "h-8 shrink-0 rounded-full border px-3 text-sm transition-colors",
                                    statusFilter === f.value
                                        ? "border-foreground bg-foreground text-background"
                                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                                )}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>
                    <span className="hidden shrink-0 text-sm text-muted-foreground sm:block" aria-live="polite">
                        {isLoading ? "Loading…" : `${totalItems.toLocaleString()} ${totalItems === 1 ? "record" : "records"}`}
                    </span>
                </div>
            </div>

            <div className="mt-4 pb-20 sm:pb-0">
                {isLoading ? (
                    <div className="space-y-2" aria-busy="true">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <Skeleton key={i} className="h-24 w-full rounded-xl lg:h-12" />
                        ))}
                    </div>
                ) : taxes.length === 0 ? (
                    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-16 text-center">
                        <div className="grid size-10 place-items-center rounded-full bg-muted">
                            <FileText className="size-5 text-muted-foreground" />
                        </div>
                        <div>
                            <p className="font-medium">No transactions found</p>
                            <p className="text-sm text-muted-foreground">
                                {searchQuery || statusFilter !== "all" ? "Try a different search or filter." : "Computed transfer tax will show up here."}
                            </p>
                        </div>
                        {(searchQuery || statusFilter !== "all") && (
                            <Button variant="outline" size="sm" onClick={() => { setSearchQuery(""); setStatusFilter("all"); }}>
                                Clear filters
                            </Button>
                        )}
                    </div>
                ) : (
                    <>
                        {/* Phones and tablets: one card per transaction */}
                        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:hidden">
                            {taxes.map((tax: any) => {
                                const status = statusOf(tax.t_status);
                                return (
                                    <li key={tax.id} className={cn("min-w-0 rounded-xl border bg-card p-4", status === "voided" && "opacity-70")}>
                                        <div className="flex items-start justify-between gap-3">
                                            <button
                                                type="button"
                                                onClick={() => handleViewComputation(tax)}
                                                className="min-w-0 text-left"
                                            >
                                                <div className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                                                    {isRecomputingId === tax.id && <Loader2 className="size-3 animate-spin" />}
                                                    {tax.t_controlNumber}
                                                </div>
                                                <div className="mt-0.5 truncate font-medium">{transfereeSummary(tax.t_transfertaxdetails)}</div>
                                                {tax.notarialDocument?.documentName && (
                                                    <div className="truncate text-xs text-muted-foreground">{tax.notarialDocument.documentName}</div>
                                                )}
                                            </button>
                                            <div className="text-right">
                                                <StatusPill status={status} />
                                                {paymentLine(tax)}
                                            </div>
                                        </div>
                                        <div className="mt-3 flex items-end justify-between gap-3">
                                            <div className="text-xs text-muted-foreground">
                                                <div>{format(new Date(tax.t_DateCompute), "MMM d, yyyy")}</div>
                                                <div>Valid until {validUntil(tax)}</div>
                                            </div>
                                            <div className={cn("text-right text-lg font-semibold tabular-nums", status === "voided" && "line-through")}>
                                                {formatPeso(Number(tax.t_TotalAmountDue))}
                                            </div>
                                        </div>
                                        <div className="mt-3 flex items-center gap-2 border-t pt-3">
                                            {primaryButton(tax, "h-9 flex-1")}
                                            {rowMenu(tax)}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>

                        {/* Laptop and up: compact table */}
                        <div className="hidden overflow-x-auto rounded-xl border lg:block">
                            <table className="w-full text-sm">
                                <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                                    <tr>
                                        <th className="px-3 py-2.5 font-medium">Control no.</th>
                                        <th className="px-3 py-2.5 font-medium">Transferee</th>
                                        <th className="hidden px-3 py-2.5 font-medium 2xl:table-cell">Computed</th>
                                        <th className="px-3 py-2.5 font-medium">Status</th>
                                        <th className="px-3 py-2.5 text-right font-medium">Amount due</th>
                                        <th className="w-px px-3 py-2.5"><span className="sr-only">Actions</span></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {taxes.map((tax: any) => {
                                        const status = statusOf(tax.t_status);
                                        return (
                                            <tr key={tax.id} className={cn("border-t transition-colors hover:bg-muted/40", status === "voided" && "text-muted-foreground")}>
                                                <td className="whitespace-nowrap px-3 py-3">
                                                    <button type="button" onClick={() => handleViewComputation(tax)} className="inline-flex items-center gap-1.5 font-mono text-[13px] hover:underline">
                                                        {isRecomputingId === tax.id && <Loader2 className="size-3 animate-spin" />}
                                                        {tax.t_controlNumber}
                                                    </button>
                                                </td>
                                                <td className="px-3 py-3">
                                                    <div className="max-w-[11rem] truncate font-medium text-foreground lg:max-w-[14rem] xl:max-w-[16rem] 2xl:max-w-[22rem]" title={transfereeSummary(tax.t_transfertaxdetails)}>{transfereeSummary(tax.t_transfertaxdetails)}</div>
                                                    {tax.notarialDocument?.documentName && (
                                                        <div className="flex max-w-[11rem] items-center gap-1 text-xs text-muted-foreground lg:max-w-[14rem] xl:max-w-[16rem] 2xl:max-w-[22rem]">
                                                            {tax.notarialDocument?.document_url && <Paperclip className="size-3 shrink-0" aria-label="Has attachment" />}
                                                            <span className="truncate">{tax.notarialDocument.documentName}</span>
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="hidden whitespace-nowrap px-3 py-3 text-muted-foreground 2xl:table-cell">
                                                    <div>{format(new Date(tax.t_DateCompute), "MMM d, yyyy")}</div>
                                                    <div className="text-xs">Valid until {validUntil(tax)}</div>
                                                </td>
                                                <td className="px-3 py-3"><StatusPill status={status} />{paymentLine(tax)}</td>
                                                <td className={cn("whitespace-nowrap px-3 py-3 text-right font-medium tabular-nums", status === "voided" && "line-through")}>
                                                    {formatPeso(Number(tax.t_TotalAmountDue))}
                                                </td>
                                                <td className="px-2 py-2">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {primaryButton(tax, "hidden h-8 xl:inline-flex")}
                                                        {rowMenu(tax)}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}

                {totalItems > 0 && (
                    <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pagination">
                        <span className="text-muted-foreground">
                            <span className="sm:hidden">{currentPage} / {totalPages}</span>
                            <span className="hidden sm:inline">{from}–{to} of {totalItems.toLocaleString()}</span>
                        </span>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" className="h-9" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1 || isLoading}>
                                <ChevronLeft /> <span className="hidden sm:inline">Previous</span>
                            </Button>
                            <span className="hidden text-muted-foreground sm:inline">Page {currentPage} of {totalPages}</span>
                            <Button variant="outline" size="sm" className="h-9" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages || isLoading}>
                                <span className="hidden sm:inline">Next</span> <ChevronRight />
                            </Button>
                        </div>
                    </nav>
                )}
            </div>

            {/* Phones: new computation as a floating button within thumb reach */}
            <Button
                onClick={() => router.push("/newTransferTax")}
                size="icon"
                className="fixed bottom-5 right-5 z-20 size-14 rounded-full shadow-lg sm:hidden"
                aria-label="New computation"
            >
                <Plus className="size-6" />
            </Button>

                    <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle className="text-red-600 flex items-center gap-2">
                                    <Trash2 className="w-5 h-5" />
                                    Confirm Deletion
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                    Are you sure you want to delete this Transfer Tax Computation? 
                                    <br /><br />
                                    <strong>Warning:</strong> Deleting this will also revert the owner names of the associated real properties back to their previous state (removing the transferee and restoring the transferors). This action cannot be undone.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
                                <AlertDialogAction 
                                    onClick={(e) => {
                                        e.preventDefault();
                                        handleDelete();
                                    }} 
                                    disabled={isDeleting}
                                    className="bg-red-600 hover:bg-red-700"
                                >
                                    {isDeleting ? "Deleting..." : "Yes, Delete & Revert Owner"}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>

                    <AlertDialog open={!!voidId} onOpenChange={(open) => !open && setVoidId(null)}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle className="text-orange-600 flex items-center gap-2">
                                    <Ban className="w-5 h-5" />
                                    Confirm Void
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                    Are you sure you want to void this Transfer Tax Computation? 
                                    <br /><br />
                                    <strong>Warning:</strong> Voiding this will revert the owner names of the associated real properties back to their previous state. If there is a captured payment, its receipt number will be marked as voided. This action cannot be undone.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel disabled={isVoiding}>Cancel</AlertDialogCancel>
                                <AlertDialogAction 
                                    onClick={(e) => {
                                        e.preventDefault();
                                        handleVoid();
                                    }} 
                                    disabled={isVoiding}
                                    className="bg-orange-600 hover:bg-orange-700"
                                >
                                    {isVoiding ? "Voiding..." : "Yes, Void Transaction"}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>

                    <Dialog open={!!overrideAction} onOpenChange={(open) => !open && setOverrideAction(null)}>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Request Administrator Override</DialogTitle>
                                <DialogDescription>
                                    You are not an administrator. Please provide a reason to request an override for this {overrideAction?.actionType} action.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="grid gap-4 py-4">
                                <div className="space-y-2">
                                    <label className="text-sm font-medium">Reason for override</label>
                                    <Input 
                                        placeholder="Enter reason..." 
                                        value={overrideReason} 
                                        onChange={(e) => setOverrideReason(e.target.value)} 
                                    />
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setOverrideAction(null)} disabled={isSubmittingOverride}>Cancel</Button>
                                <Button 
                                    onClick={handleOverrideSubmit} 
                                    disabled={isSubmittingOverride || !overrideReason}
                                >
                                    {isSubmittingOverride ? "Submitting..." : "Submit Request"}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>

                    <NotarialCorrectionDialog
                        notarialId={correctingNotarialId}
                        open={!!correctingNotarialId}
                        onOpenChange={(open) => !open && setCorrectingNotarialId(null)}
                        onSaved={() => loadTaxes()}
                    />
                    <TransferTaxEditDialog 
                        open={!!editingTax} 
                        onOpenChange={(open) => !open && setEditingTax(null)}
                        taxData={editingTax}
                        isAdmin={user.role === "ADMIN"}
                        onSuccess={() => {
                            setEditingTax(null);
                            loadTaxes();
                        }}
                        onFullRevert={() => {
                            if (editingTax) {
                                setDeleteId(editingTax.id);
                            }
                        }}
                    />

                    <TransferTaxPaymentDialog
                        isOpen={!!paymentTax}
                        onOpenChange={(open) => !open && setPaymentTax(null)}
                        tax={paymentTax}
                        onSuccess={() => {
                            setPaymentTax(null);
                            loadTaxes();
                        }}
                    />

                    <TransferTaxApprovalDialog
                        isOpen={!!approvingTax}
                        onOpenChange={(open) => !open && setApprovingTax(null)}
                        tax={approvingTax}
                        currentUser={user}
                        onApprovalSuccess={() => {
                            setApprovingTax(null);
                            loadTaxes();
                        }}
                    />
        </PageShell>
    );
}

const PILL: Record<TaxStatus, string> = {
    pending: "text-amber-700 border-amber-200 dark:text-amber-400 dark:border-amber-900",
    approved: "text-primary border-primary/30",
    paid: "text-emerald-700 border-emerald-200 dark:text-emerald-400 dark:border-emerald-900",
    voided: "text-muted-foreground",
};

function StatusPill({ status }: { status: TaxStatus }) {
    return (
        <span className={cn("inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", PILL[status])}>
            {STATUS_LABEL[status]}
        </span>
    );
}
