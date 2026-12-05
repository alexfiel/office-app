"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { filtersFromParams, reportPeriodLabel, shortPeriod } from "@/lib/collections-view";
import { cn } from "@/lib/utils";

const MODES = [
  { value: "single", label: "Day" },
  { value: "range", label: "Range" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
] as const;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function CollectionFilter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const thisYear = new Date().getFullYear().toString();

  const [filterType, setFilterType] = useState(() => searchParams.get("filterType") || "single");
  const [date, setDate] = useState(() => searchParams.get("date") || "");
  const [startDate, setStartDate] = useState(() => searchParams.get("startDate") || "");
  const [endDate, setEndDate] = useState(() => searchParams.get("endDate") || "");
  const [month, setMonth] = useState(() => searchParams.get("month") || "");
  const [year, setYear] = useState(() => searchParams.get("year") || thisYear);
  const [week, setWeek] = useState(() => searchParams.get("week") || "");
  const [quarter, setQuarter] = useState(() => searchParams.get("quarter") || "1");

  useEffect(() => {
    setFilterType(searchParams.get("filterType") || "single");
    setDate(searchParams.get("date") || "");
    setStartDate(searchParams.get("startDate") || "");
    setEndDate(searchParams.get("endDate") || "");
    setMonth(searchParams.get("month") || "");
    setYear(searchParams.get("year") || thisYear);
    setWeek(searchParams.get("week") || "");
    setQuarter(searchParams.get("quarter") || "1");
  }, [searchParams, thisYear]);

  const applied = reportPeriodLabel(filtersFromParams(Object.fromEntries(searchParams.entries())));

  const handleFilter = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    params.set("filterType", filterType);
    if (filterType === "single" && date) params.set("date", date);
    if (filterType === "range" && startDate && endDate) {
      params.set("startDate", startDate);
      params.set("endDate", endDate);
    }
    if (filterType === "month" && month) params.set("month", month);
    if (filterType === "year" && year) params.set("year", year);
    if (filterType === "week" && week) params.set("week", week);
    if (filterType === "quarter" && quarter && year) {
      params.set("quarter", quarter);
      params.set("year", year);
    }
    router.push(`/cashier/collections?${params.toString()}`);
  };

  const handleClear = () => router.push("/cashier/collections");

  const monthPart = month ? month.split("-")[1] : "";
  const monthYear = month ? month.split("-")[0] : year;

  return (
    <form onSubmit={handleFilter} className="space-y-3" aria-label="Filter by period">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Period" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={filterType === m.value}
              onClick={() => setFilterType(m.value)}
              className={cn(
                "h-8 shrink-0 rounded-full border px-3 text-sm transition-colors",
                filterType === m.value
                  ? "border-foreground bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        {applied && (
          <span className="inline-flex h-8 items-center gap-1 rounded-full bg-muted pl-3 pr-1 text-sm">
            <span className="text-muted-foreground">Showing</span> {shortPeriod(applied)}
            <button
              type="button"
              onClick={handleClear}
              className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
              aria-label="Clear period filter"
            >
              <X className="size-3.5" />
            </button>
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {filterType === "single" && (
          <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10 sm:w-48" required />
        )}

        {filterType === "range" && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Input type="date" aria-label="From" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-10 sm:w-44" required />
            <Input type="date" aria-label="To" value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className="h-10 sm:w-44" required />
          </div>
        )}

        {filterType === "week" && (
          <Input type="week" aria-label="Week" value={week} onChange={(e) => setWeek(e.target.value)} className="h-10 sm:w-48" required />
        )}

        {filterType === "month" && (
          <div className="grid grid-cols-[1fr_6rem] gap-2 sm:flex">
            <Select value={monthPart} onValueChange={(m) => setMonth(`${monthYear || thisYear}-${m}`)}>
              <SelectTrigger className="h-10 w-full sm:w-40" aria-label="Month">
                <SelectValue placeholder="Month" />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1).padStart(2, "0")}>{name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Year"
              min="2000"
              max="2100"
              value={monthYear}
              onChange={(e) => {
                const y = e.target.value;
                setYear(y);
                if (monthPart) setMonth(`${y}-${monthPart}`);
              }}
              className="h-10 sm:w-24"
              required
            />
          </div>
        )}

        {filterType === "quarter" && (
          <div className="grid grid-cols-[1fr_6rem] gap-2 sm:flex">
            <Select value={quarter} onValueChange={setQuarter}>
              <SelectTrigger className="h-10 w-full sm:w-40" aria-label="Quarter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Q1 (Jan–Mar)</SelectItem>
                <SelectItem value="2">Q2 (Apr–Jun)</SelectItem>
                <SelectItem value="3">Q3 (Jul–Sep)</SelectItem>
                <SelectItem value="4">Q4 (Oct–Dec)</SelectItem>
              </SelectContent>
            </Select>
            <Input type="number" inputMode="numeric" aria-label="Year" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} className="h-10 sm:w-24" required />
          </div>
        )}

        {filterType === "year" && (
          <Input type="number" inputMode="numeric" aria-label="Year" min="2000" max="2100" value={year} onChange={(e) => setYear(e.target.value)} className="h-10 sm:w-28" required />
        )}

        <Button type="submit" variant="secondary" className="h-10">
          Show collections
        </Button>
      </div>
    </form>
  );
}
