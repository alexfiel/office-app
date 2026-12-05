"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Edit, FileStack, Loader2, MoreHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { EditDailyCollectionModal } from "@/components/cashier/edit-daily-collection-modal";
import { ReportDailyCollection } from "@/components/cashier/report-daily-collection";
import { ReportSummaryCollections } from "@/components/cashier/report-summary-collections";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteDailyCollection } from "@/lib/actions/daily-collections";
import { formatPeso } from "@/lib/format";
import type { Approver } from "@/lib/signatories";

/* eslint-disable @typescript-eslint/no-explicit-any */
interface DailyCollectionsTableProps {
  reports: any[];
  userName: string;
  approver: Approver;
  isAdmin?: boolean;
  filterType?: string;
  reportPeriod?: string;
}

export function DailyCollectionsTable({ reports, userName, approver, isAdmin, filterType, reportPeriod }: DailyCollectionsTableProps) {
  const [editingReport, setEditingReport] = useState<any | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!deleting) return;
    setIsDeleting(true);
    try {
      const res = await deleteDailyCollection(deleting.id);
      if (res.success) {
        toast.success(`Daily report ${deleting.controlNo} deleted.`);
        setDeleting(null);
      } else {
        toast.error(res.error || "Couldn't delete the daily report.");
      }
    } catch {
      toast.error("Couldn't delete the daily report.");
    } finally {
      setIsDeleting(false);
    }
  };

  if (reports.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
        <FileStack className="size-5 text-muted-foreground" />
        <p className="font-medium">No daily reports</p>
        <p className="max-w-xs text-sm text-muted-foreground">Consolidate entries on the Entries tab to create one.</p>
      </div>
    );
  }

  const grandTotal = reports.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
  const showSummary = !!filterType && filterType !== "single";

  const actions = (report: any) => (
    <div className="flex items-center justify-end gap-1">
      <ReportDailyCollection report={report} userName={userName} approver={approver} />
      {isAdmin && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label={`More actions for ${report.controlNo}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setEditingReport(report)}>
              <Edit /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => setDeleting(report)}>
              <Trash2 /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );

  return (
    <div className="@container space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
        <div>
          <div className="text-xs text-muted-foreground">
            {reportPeriod ? "" : "Latest "}
            {reports.length} {reports.length === 1 ? "report" : "reports"}
          </div>
          <div className="text-lg font-semibold tabular-nums">{formatPeso(grandTotal)}</div>
        </div>
        {showSummary && (
          <ReportSummaryCollections
            reports={reports}
            userName={userName}
            approver={approver}
            reportPeriod={reportPeriod || ""}
            filterType={filterType}
          />
        )}
      </div>

      {/* Narrow: cards */}
      <ul className="grid gap-2 @xl:grid-cols-2 @3xl:hidden">
        {reports.map((report) => (
          <li key={report.id} className="rounded-xl border bg-card p-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-sm font-medium">{report.controlNo}</span>
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatPeso(Number(report.totalAmount))}</span>
            </div>
            <div className="mt-0.5 flex justify-between gap-3 text-xs text-muted-foreground">
              <span>{format(new Date(report.date), "MMM d, yyyy · h:mm a")}</span>
              <span className="whitespace-nowrap tabular-nums">Deposits {formatPeso(Number(report.totalDeposits))}</span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 border-t pt-2">
              <span className="min-w-0 truncate text-xs text-muted-foreground">{report.user?.name || "Unknown"}</span>
              {actions(report)}
            </div>
          </li>
        ))}
      </ul>

      {/* Wide: table */}
      <div className="hidden overflow-x-auto rounded-xl border @3xl:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-medium">Control no.</th>
              <th className="px-3 py-2.5 font-medium">Consolidated</th>
              <th className="px-3 py-2.5 font-medium">By</th>
              <th className="px-3 py-2.5 text-right font-medium">Deposits</th>
              <th className="px-3 py-2.5 text-right font-medium">Total</th>
              <th className="w-px px-3 py-2.5"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {reports.map((report) => (
              <tr key={report.id} className="border-t transition-colors hover:bg-muted/40">
                <td className="whitespace-nowrap px-3 py-2.5 font-medium">{report.controlNo}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{format(new Date(report.date), "MMM d, yyyy h:mm a")}</td>
                <td className="px-3 py-2.5 text-muted-foreground">
                  <span className="block max-w-[10rem] truncate">{report.user?.name || "Unknown"}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-muted-foreground">{formatPeso(Number(report.totalDeposits))}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums">{formatPeso(Number(report.totalAmount))}</td>
                <td className="px-2 py-1.5">{actions(report)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editingReport && (
        <EditDailyCollectionModal report={editingReport} isOpen={!!editingReport} onClose={() => setEditingReport(null)} />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !isDeleting && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete daily report {deleting?.controlNo}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its collections go back to the Entries tab so they can be consolidated again. This can&apos;t be undone.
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
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {isDeleting && <Loader2 className="animate-spin" />}
              Delete report
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
