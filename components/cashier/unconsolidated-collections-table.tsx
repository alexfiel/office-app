"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Inbox, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { CollectionTableActions } from "@/components/cashier/collection-table-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { createDailyCollection } from "@/lib/actions/daily-collections";
import { itemCodes, selectedTotal } from "@/lib/collections-view";
import { formatPeso } from "@/lib/format";
import { cn } from "@/lib/utils";

interface UnconsolidatedCollectionsTableProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  collections: any[];
  isAdmin: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const breakdown = (col: any) =>
  col.collectionItems?.map((i: any) => `${i.collectionCategory?.name}: ${formatPeso(Number(i.amount))}`).join("\n");

export function UnconsolidatedCollectionsTable({ collections, isAdmin }: UnconsolidatedCollectionsTableProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isConsolidating, setIsConsolidating] = useState(false);

  const allSelected = collections.length > 0 && selectedIds.length === collections.length;
  const someSelected = selectedIds.length > 0 && !allSelected;

  const toggleAll = (checked: boolean) => setSelectedIds(checked ? collections.map((c) => c.id) : []);
  const toggleOne = (id: string, checked: boolean) =>
    setSelectedIds((prev) => (checked ? [...prev, id] : prev.filter((i) => i !== id)));

  const handleConsolidate = async () => {
    if (selectedIds.length === 0) return;
    setIsConsolidating(true);
    const res = await createDailyCollection(selectedIds);
    if (res.success) {
      toast.success(`Daily report created: ${res.data?.controlNo}`);
      setSelectedIds([]);
    } else {
      toast.error(res.error || "Couldn't create the daily report.");
    }
    setIsConsolidating(false);
  };

  if (collections.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-12 text-center">
        <Inbox className="size-5 text-muted-foreground" />
        <p className="font-medium">Nothing to consolidate</p>
        <p className="max-w-xs text-sm text-muted-foreground">New collections appear here until they&apos;re added to a daily report.</p>
      </div>
    );
  }

  const total = selectedTotal(collections, selectedIds);

  return (
    <div className="@container space-y-2">
      {/* Narrow: tappable cards */}
      <ul className="space-y-2 @3xl:hidden">
        {collections.map((col) => {
          const checked = selectedIds.includes(col.id);
          return (
            <li key={col.id} className={cn("flex items-start gap-3 rounded-xl border bg-card p-3 transition-colors", checked && "border-primary/40 bg-primary/5")}>
              <label htmlFor={`sel-${col.id}`} className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                <Checkbox id={`sel-${col.id}`} className="mt-0.5" checked={checked} onCheckedChange={(c) => toggleOne(col.id, c as boolean)} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-medium">{col.controlNo}</span>
                    <span className="whitespace-nowrap font-semibold tabular-nums">{formatPeso(Number(col.totalAmount))}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={breakdown(col)}>
                    {format(new Date(col.date), "MMM d, yyyy")} · {itemCodes(col.collectionItems)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{col.user?.name || "Unknown"}</span>
                </span>
              </label>
              {isAdmin && <CollectionTableActions collection={col} />}
            </li>
          );
        })}
      </ul>

      {/* Wide: table */}
      <div className="hidden overflow-x-auto rounded-xl border @3xl:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2.5">
                <Checkbox
                  aria-label="Select all"
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  onCheckedChange={(c) => toggleAll(c === true)}
                />
              </th>
              <th className="px-3 py-2.5 font-medium">Control no.</th>
              <th className="px-3 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Categories</th>
              <th className="px-3 py-2.5 font-medium">Recorded by</th>
              <th className="px-3 py-2.5 text-right font-medium">Total</th>
              {isAdmin && <th className="w-px px-2 py-2.5"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {collections.map((col) => {
              const checked = selectedIds.includes(col.id);
              return (
                <tr
                  key={col.id}
                  className={cn("cursor-pointer border-t transition-colors hover:bg-muted/40", checked && "bg-primary/5 hover:bg-primary/5")}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button,[role=menuitem]")) return;
                    toggleOne(col.id, !checked);
                  }}
                >
                  <td className="px-3 py-2.5">
                    <Checkbox aria-label={`Select ${col.controlNo}`} checked={checked} onCheckedChange={(c) => toggleOne(col.id, c as boolean)} />
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-medium">{col.controlNo}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">{format(new Date(col.date), "MMM d, yyyy")}</td>
                  <td className="px-3 py-2.5 text-muted-foreground" title={breakdown(col)}>
                    <span className="block max-w-[12rem] truncate">{itemCodes(col.collectionItems)}</span>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    <span className="block max-w-[10rem] truncate">{col.user?.name || "Unknown"}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums">{formatPeso(Number(col.totalAmount))}</td>
                  {isAdmin && (
                    <td className="px-2 py-1.5 text-right">
                      <CollectionTableActions collection={col} />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selection bar: stays at the bottom of the screen while the list is in view */}
      <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border bg-background/95 p-2 pl-3 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm @3xl:hidden">
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            onCheckedChange={(c) => toggleAll(c === true)}
            aria-label="Select all"
          />
          All
        </label>
        <div className="min-w-0 flex-1 text-sm" aria-live="polite">
          {selectedIds.length === 0 ? (
            <span className="text-muted-foreground">{collections.length} waiting</span>
          ) : (
            <>
              <span className="text-muted-foreground">{selectedIds.length} selected · </span>
              <span className="font-semibold tabular-nums">{formatPeso(total)}</span>
            </>
          )}
        </div>
        <Button onClick={handleConsolidate} disabled={selectedIds.length === 0 || isConsolidating} className="shrink-0">
          {isConsolidating && <Loader2 className="animate-spin" />}
          Consolidate
        </Button>
      </div>
    </div>
  );
}
