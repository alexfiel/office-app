"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    createHoliday,
    deleteHoliday,
    listHolidays,
    updateHoliday,
    type HolidayItem,
    type HolidayType,
} from "@/lib/actions/holiday-actions";

const TYPE_LABELS: Record<HolidayType, string> = {
    REGULAR: "Regular (national)",
    SPECIAL: "Special non-working",
    LOCAL: "Local (city)",
};

const emptyForm = { date: "", name: "", type: "LOCAL" as HolidayType, recurring: false };

function formatDay(key: string, recurring: boolean) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return recurring
        ? date.toLocaleDateString("en-US", { month: "long", day: "numeric" }) + " (every year)"
        : date.toLocaleDateString("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric" });
}

/** Register the non-working days that move transfer tax due dates. Admins and approvers only. */
export function AdminHolidaysManager() {
    const [holidays, setHolidays] = useState<HolidayItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState(emptyForm);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [year, setYear] = useState(String(new Date().getFullYear()));

    const refresh = async () => {
        try {
            setHolidays(await listHolidays());
        } catch {
            toast.error("Could not load holidays.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refresh();
    }, []);

    const years = useMemo(() => {
        const set = new Set(holidays.filter((h) => !h.recurring).map((h) => h.date.slice(0, 4)));
        set.add(String(new Date().getFullYear()));
        return [...set].sort();
    }, [holidays]);

    const visible = holidays.filter((h) => h.recurring || year === "all" || h.date.startsWith(year));

    const resetForm = () => {
        setForm(emptyForm);
        setEditingId(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const res = editingId ? await updateHoliday(editingId, form) : await createHoliday(form);
            if (res.error) {
                toast.error(res.error);
                return;
            }
            toast.success(editingId ? "Holiday updated." : "Holiday added.");
            resetForm();
            await refresh();
        } catch {
            toast.error("Could not save the holiday.");
        } finally {
            setSaving(false);
        }
    };

    const handleEdit = (h: HolidayItem) => {
        setEditingId(h.id);
        setForm({ date: h.date, name: h.name, type: h.type, recurring: h.recurring });
    };

    const handleDelete = async (h: HolidayItem) => {
        if (!window.confirm(`Remove "${h.name}" (${h.date})?`)) return;
        const res = await deleteHoliday(h.id);
        if (res.error) {
            toast.error(res.error);
            return;
        }
        toast.success("Holiday removed.");
        if (editingId === h.id) resetForm();
        await refresh();
    };

    return (
        <div className="space-y-6">
            <form onSubmit={handleSubmit} className="grid gap-4 rounded-lg border p-4 sm:grid-cols-[10rem_1fr_12rem_auto] sm:items-end">
                <div className="space-y-2">
                    <Label htmlFor="holiday-date">Date</Label>
                    <Input
                        id="holiday-date"
                        type="date"
                        required
                        value={form.date}
                        onChange={(e) => setForm({ ...form, date: e.target.value })}
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="holiday-name">Name</Label>
                    <Input
                        id="holiday-name"
                        required
                        placeholder="e.g. Tagbilaran City Charter Day"
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="holiday-type">Type</Label>
                    <NativeSelect
                        id="holiday-type"
                        className="w-full"
                        value={form.type}
                        onChange={(e) => setForm({ ...form, type: e.target.value as HolidayType })}
                    >
                        {(Object.keys(TYPE_LABELS) as HolidayType[]).map((t) => (
                            <NativeSelectOption key={t} value={t}>
                                {TYPE_LABELS[t]}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                </div>
                <div className="flex gap-2">
                    <Button type="submit" disabled={saving}>
                        {editingId ? <Pencil className="size-4" /> : <Plus className="size-4" />}
                        {editingId ? "Save" : "Add"}
                    </Button>
                    {editingId && (
                        <Button type="button" variant="ghost" onClick={resetForm} aria-label="Cancel editing">
                            <X className="size-4" />
                        </Button>
                    )}
                </div>
                <label className="flex items-center gap-2 text-sm sm:col-span-4">
                    <Checkbox
                        checked={form.recurring}
                        onCheckedChange={(v) => setForm({ ...form, recurring: v === true })}
                    />
                    Same date every year (e.g. Rizal Day). Leave unchecked for holidays whose date changes, such as Holy Week.
                </label>
            </form>

            <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-muted-foreground">
                    A transfer tax due date that falls on a weekend or on one of these days moves to the next working day.
                </p>
                <NativeSelect size="sm" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
                    {years.map((y) => (
                        <NativeSelectOption key={y} value={y}>
                            {y}
                        </NativeSelectOption>
                    ))}
                    <NativeSelectOption value="all">All years</NativeSelectOption>
                </NativeSelect>
            </div>

            <div className="rounded-lg border">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Name</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead className="w-24 text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {loading ? (
                            <TableRow>
                                <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                                    Loading holidays…
                                </TableCell>
                            </TableRow>
                        ) : visible.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                                    No holidays registered for {year === "all" ? "any year" : year}.
                                </TableCell>
                            </TableRow>
                        ) : (
                            visible.map((h) => (
                                <TableRow key={h.id}>
                                    <TableCell className="whitespace-nowrap">{formatDay(h.date, h.recurring)}</TableCell>
                                    <TableCell className="font-medium">{h.name}</TableCell>
                                    <TableCell>
                                        <Badge variant={h.type === "LOCAL" ? "default" : "secondary"}>{TYPE_LABELS[h.type]}</Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(h)} aria-label={`Edit ${h.name}`}>
                                            <Pencil className="size-4" />
                                        </Button>
                                        <Button variant="ghost" size="icon" onClick={() => handleDelete(h)} aria-label={`Remove ${h.name}`}>
                                            <Trash2 className="size-4" />
                                        </Button>
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
