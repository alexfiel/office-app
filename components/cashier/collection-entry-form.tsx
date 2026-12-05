"use client";

import { useState, useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPeso } from "@/lib/format";
import { groupCategories } from "@/lib/collections-view";
import { getCollectionCategories } from "@/lib/actions/cashier";
import { createCollection } from "@/lib/actions/collections";

const collectionSchema = z.object({
  date: z.string().nonempty("Date is required"),
  items: z.array(z.object({
    categoryId: z.string(),
    categoryName: z.string(),
    amount: z.coerce.number().positive("Amount must be a positive number").max(1000000000, "Amount exceeds maximum allowed value (1 Billion)"),
  })).min(1, "At least one category must be selected"),
});

type CollectionFormValues = z.infer<typeof collectionSchema>;

export function CollectionEntryForm({ onSuccess }: { onSuccess?: () => void }) {
  const [categories, setCategories] = useState<any[]>([]);
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState("");

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { errors },
  } = useForm<CollectionFormValues>({
    resolver: zodResolver(collectionSchema) as any,
    defaultValues: {
      date: new Date().toISOString().split("T")[0],
      items: [],
    },
  });

  const { fields, replace } = useFieldArray({
    control,
    name: "items",
  });

  const formValues = watch();

  useEffect(() => {
    async function loadCategories() {
      const res = await getCollectionCategories();
      if (res.success) {
        setCategories(res.data || []);
      }
    }
    loadCategories();
  }, []);

  const handleCategoryToggle = (id: string, checked: boolean) => {
    setSelectedCategoryIds((prev) =>
      checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((catId) => catId !== id)
    );
  };

  const handleNextStep = () => {
    if (selectedCategoryIds.length === 0) {
      toast.error("Pick at least one category.");
      return;
    }

    // Populate the field array with the selected categories
    const newItems = selectedCategoryIds.map((id) => {
      const existingItem = formValues.items?.find((item) => item.categoryId === id);
      const cat = categories.find((c) => c.id === id);
      return {
        categoryId: id,
        categoryName: cat ? `${cat.name} (${cat.code})` : id,
        // Empty (not 0) so typing doesn't give "01500"; validation still requires a positive amount.
        amount: existingItem ? existingItem.amount : ("" as unknown as number),
      };
    });
    
    replace(newItems);
    setStep(2);
  };

  const onSubmitReview = () => {
    setIsConfirming(true);
  };

  const handleFinalSubmit = async () => {
    setIsSubmitting(true);

    const result = await createCollection({
      date: new Date(formValues.date),
      items: formValues.items.map(item => ({
        categoryId: item.categoryId,
        amount: Number(item.amount),
      })),
    });

    if (result.success) {
      toast.success(`Collection saved: ${result.data?.controlNo}`);
      reset({
        date: new Date().toISOString().split("T")[0],
        items: [],
      });
      setSelectedCategoryIds([]);
      setCategoryQuery("");
      setStep(1);
      setIsConfirming(false);
      if (onSuccess) onSuccess();
    } else {
      toast.error(result.error || "Failed to record collection.");
    }
    setIsSubmitting(false);
  };

  const computedTotal = formValues.items?.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) || 0;

  const grouped = groupCategories(categories, categoryQuery);
  const peso = (n: number) => formatPeso(n);

  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <header className="flex items-start justify-between gap-4 border-b p-4">
        <div>
          <h2 className="font-medium">New collection</h2>
          <p className="text-sm text-muted-foreground">
            {step === 1 ? "Pick the categories you collected." : "Enter the amount for each category."}
          </p>
        </div>
        <ol className="flex shrink-0 items-center gap-1.5 text-xs" aria-label="Steps">
          {[1, 2].map((n) => (
            <li
              key={n}
              aria-current={step === n ? "step" : undefined}
              className={cn(
                "grid size-6 place-items-center rounded-full border tabular-nums",
                step === n ? "border-foreground bg-foreground text-background" : step > n ? "border-foreground/40 text-foreground" : "text-muted-foreground"
              )}
            >
              {n}
            </li>
          ))}
        </ol>
      </header>

      {step === 1 && (
        <div className="space-y-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="date">Date collected</Label>
              <Input id="date" type="date" className="h-10" {...register("date")} />
              {errors.date && <p className="text-sm text-destructive">{errors.date.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cat-search">Find a category</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="cat-search"
                  type="search"
                  placeholder="Name or code"
                  className="h-10 pl-9"
                  value={categoryQuery}
                  onChange={(e) => setCategoryQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="max-h-[26rem] space-y-4 overflow-y-auto overscroll-contain rounded-lg border p-2">
            {categories.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted-foreground">No categories yet. Add them in Collection settings.</p>
            ) : grouped.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted-foreground">No category matches &ldquo;{categoryQuery}&rdquo;.</p>
            ) : (
              grouped.map(([groupName, groupCats]) => (
                <fieldset key={groupName} className="space-y-1">
                  <legend className="px-2 pb-1 text-xs font-medium text-muted-foreground">{groupName}</legend>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {groupCats.map((cat: any) => {
                      const checked = selectedCategoryIds.includes(cat.id);
                      return (
                        <label
                          key={cat.id}
                          htmlFor={`cat-${cat.id}`}
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors hover:bg-muted",
                            checked && "bg-primary/5"
                          )}
                        >
                          <Checkbox
                            id={`cat-${cat.id}`}
                            checked={checked}
                            onCheckedChange={(c) => handleCategoryToggle(cat.id, c as boolean)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{cat.name}</span>
                            {cat.code && <span className="text-xs text-muted-foreground">{cat.code}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-t pt-4">
            <span className="text-sm text-muted-foreground" aria-live="polite">
              {selectedCategoryIds.length === 0 ? "None selected" : `${selectedCategoryIds.length} selected`}
            </span>
            <Button type="button" onClick={handleNextStep} disabled={selectedCategoryIds.length === 0}>
              Enter amounts
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form onSubmit={handleSubmit(onSubmitReview)} className="p-4">
          <p className="mb-3 text-sm text-muted-foreground">
            {formValues.date ? format(new Date(`${formValues.date}T00:00`), "EEEE, MMMM d, yyyy") : ""}
          </p>
          <ul className="divide-y rounded-lg border">
            {fields.map((field, index) => (
              <li key={field.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:gap-4">
                <Label htmlFor={`items.${index}.amount`} className="min-w-0 flex-1 font-normal">
                  {field.categoryName}
                </Label>
                <div className="sm:w-44">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">₱</span>
                    <Input
                      id={`items.${index}.amount`}
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      className="h-10 pl-7 text-right tabular-nums"
                      autoFocus={index === 0}
                      {...register(`items.${index}.amount`)}
                    />
                  </div>
                  {errors.items?.[index]?.amount && (
                    <p className="mt-1 text-xs text-destructive">{errors.items[index]?.amount?.message}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="sticky bottom-0 -mx-4 mt-4 flex flex-col gap-3 border-t bg-card px-4 pb-1 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-xs text-muted-foreground">Total</div>
              <div className="text-2xl font-semibold tabular-nums">{peso(computedTotal)}</div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button type="button" variant="outline" onClick={() => setStep(1)}>Back</Button>
              <Button type="submit">Review</Button>
            </div>
          </div>
        </form>
      )}

      <Dialog open={isConfirming} onOpenChange={setIsConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Save this collection?</DialogTitle>
            <DialogDescription>
              {formValues.date ? format(new Date(`${formValues.date}T00:00`), "MMMM d, yyyy") : ""} · check the amounts before saving.
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-[50vh] divide-y overflow-y-auto text-sm">
            {formValues.items?.map((item, i) => (
              <li key={i} className="flex justify-between gap-4 py-2">
                <span className="min-w-0 truncate">{item.categoryName}</span>
                <span className="whitespace-nowrap tabular-nums">{peso(Number(item.amount))}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-baseline justify-between border-t pt-3">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="text-xl font-semibold tabular-nums">{peso(computedTotal)}</span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConfirming(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button onClick={handleFinalSubmit} disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Save collection"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
