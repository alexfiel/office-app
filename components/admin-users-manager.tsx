"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Ban, KeyRound, Loader2, MoreHorizontal, Pencil, Plus, Search, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
    createUser,
    listUsers,
    resetUserPassword,
    setUserActive,
    updateUser,
    type AdminUserRow,
    type AuditRow,
} from "@/lib/actions/user-admin-actions";
import { MIN_PASSWORD, ROLES } from "@/lib/user-admin";

const ACTION_LABEL: Record<string, string> = {
    "user.created": "Added",
    "user.updated": "Edited",
    "user.disabled": "Disabled",
    "user.enabled": "Enabled",
    "user.password_reset": "Password reset",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

/** Admin → Users: every account, with add, edit, reset password and disable / enable. */
export function AdminUsersManager() {
    const { data: session } = useSession();
    const myId = session?.user?.id;
    const [users, setUsers] = useState<AdminUserRow[] | null>(null);
    const [audit, setAudit] = useState<AuditRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState<AdminUserRow | null>(null);
    const [resetting, setResetting] = useState<AdminUserRow | null>(null);
    const [disabling, setDisabling] = useState<AdminUserRow | null>(null);

    const load = () =>
        listUsers().then((r) => {
            if (r.error) setError(r.error);
            else {
                setUsers(r.users ?? []);
                setAudit(r.audit ?? []);
            }
        });
    useEffect(() => {
        load();
    }, []);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (users ?? []).filter(
            (u) =>
                (!roleFilter || u.role === roleFilter) &&
                (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.designation.toLowerCase().includes(q))
        );
    }, [users, query, roleFilter]);

    const toggleActive = async (u: AdminUserRow, active: boolean) => {
        const r = await setUserActive(u.id, active);
        if (r.error) toast.error(r.error);
        else {
            toast.success(`${u.name} ${active ? "enabled" : "disabled"}.`);
            load();
        }
    };

    if (error) return <p className="text-sm text-destructive">{error}</p>;
    if (!users) {
        return (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading users…
            </p>
        );
    }

    return (
        <div className="space-y-8">
            <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                        <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
                        <Input className="h-9 w-64 pl-8" placeholder="Search name, email, designation" value={query} onChange={(e) => setQuery(e.target.value)} />
                    </div>
                    <NativeSelect className="w-40" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
                        <NativeSelectOption value="">All roles</NativeSelectOption>
                        {ROLES.map((r) => (
                            <NativeSelectOption key={r} value={r}>
                                {r}
                            </NativeSelectOption>
                        ))}
                    </NativeSelect>
                    <span className="text-sm text-muted-foreground">
                        {shown.length} of {users.length}
                    </span>
                    <Button className="ml-auto" size="sm" onClick={() => setAdding(true)}>
                        <Plus /> Add user
                    </Button>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Name</TableHead>
                                <TableHead>Email</TableHead>
                                <TableHead>Designation</TableHead>
                                <TableHead>Role</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead>Joined</TableHead>
                                <TableHead className="w-10" />
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {shown.map((u) => (
                                <TableRow key={u.id} className={u.isActive ? "" : "text-muted-foreground"}>
                                    <TableCell className="font-medium">
                                        {u.name}
                                        {u.id === myId && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}
                                    </TableCell>
                                    <TableCell>{u.email}</TableCell>
                                    <TableCell>{u.designation || "—"}</TableCell>
                                    <TableCell>
                                        <Badge variant={u.role === "ADMIN" ? "default" : "secondary"}>{u.role}</Badge>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-col gap-0.5">
                                            <Badge variant={u.isActive ? "outline" : "destructive"} className="w-fit">
                                                {u.isActive ? "Active" : "Disabled"}
                                            </Badge>
                                            {u.isActive && u.mustChangePassword && <span className="text-xs text-muted-foreground">Must change password</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell>{new Date(u.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</TableCell>
                                    <TableCell>
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <Button variant="ghost" size="icon" className="size-8" aria-label={`Actions for ${u.name}`}>
                                                    <MoreHorizontal />
                                                </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => setEditing(u)}>
                                                    <Pencil /> Edit
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={() => setResetting(u)}>
                                                    <KeyRound /> Reset password
                                                </DropdownMenuItem>
                                                {u.id !== myId && (
                                                    <>
                                                        <DropdownMenuSeparator />
                                                        {u.isActive ? (
                                                            <DropdownMenuItem variant="destructive" onClick={() => setDisabling(u)}>
                                                                <Ban /> Disable
                                                            </DropdownMenuItem>
                                                        ) : (
                                                            <DropdownMenuItem onClick={() => toggleActive(u, true)}>
                                                                <UserCheck /> Enable
                                                            </DropdownMenuItem>
                                                        )}
                                                    </>
                                                )}
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </TableCell>
                                </TableRow>
                            ))}
                            {shown.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                                        No users match.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
            </div>

            <div className="space-y-3">
                <h3 className="text-sm font-medium">Recent changes</h3>
                {audit.length === 0 ? (
                    <p className="text-sm text-muted-foreground">None yet.</p>
                ) : (
                    <ul className="divide-y rounded-lg border text-sm">
                        {audit.map((a) => (
                            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                                <span className="w-36 shrink-0 text-muted-foreground">{when(a.createdAt)}</span>
                                <Badge variant={a.action === "user.disabled" ? "destructive" : "secondary"}>{ACTION_LABEL[a.action] ?? a.action}</Badge>
                                <span className="font-medium">{a.userName ?? "—"}</span>
                                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{describe(a.data)}</span>
                                <span className="text-xs text-muted-foreground">by {a.actorName ?? "—"}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <AddUserDialog open={adding} onOpenChange={setAdding} onDone={load} />
            <EditUserDialog user={editing} onClose={() => setEditing(null)} onDone={load} isSelf={editing?.id === myId} />
            <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} onDone={load} />

            <AlertDialog open={!!disabling} onOpenChange={(o) => !o && setDisabling(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Disable {disabling?.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            They are signed out within a minute and cannot sign in again until enabled. Their records stay.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive text-white hover:bg-destructive/90"
                            onClick={() => {
                                if (disabling) toggleActive(disabling, false);
                                setDisabling(null);
                            }}
                        >
                            Disable
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}

function describe(data: unknown): string {
    if (!data || typeof data !== "object") return "";
    return Object.entries(data as Record<string, unknown>)
        .map(([k, v]) => {
            const change = v as { from?: unknown; to?: unknown } | null;
            return change && typeof change === "object" && "from" in change ? `${k}: ${String(change.from)} → ${String(change.to)}` : `${k}: ${String(v)}`;
        })
        .join(" · ");
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
    return (
        <div className="grid gap-1.5">
            <Label htmlFor={id}>{label}</Label>
            {children}
        </div>
    );
}

function RoleSelect({ id, value, onChange, disabled }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
    return (
        <NativeSelect id={id} className="w-full" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
            {ROLES.map((r) => (
                <NativeSelectOption key={r} value={r}>
                    {r}
                </NativeSelectOption>
            ))}
        </NativeSelect>
    );
}

function AddUserDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
    const empty = { name: "", email: "", designation: "", role: "USER", password: "" };
    const [form, setForm] = useState(empty);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const set = (k: keyof typeof empty) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        try {
            const r = await createUser(form);
            if (r.error) setError(r.error);
            else {
                toast.success(`${form.name.trim()} added. Give them the temporary password; they set their own at first sign-in.`);
                setForm(empty);
                onOpenChange(false);
                onDone();
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog
            open={open}
            onOpenChange={(o) => {
                if (!o) setError(null);
                onOpenChange(o);
            }}
        >
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Add user</DialogTitle>
                        <DialogDescription>They must change the temporary password the first time they sign in.</DialogDescription>
                    </DialogHeader>
                    <Field id="add-name" label="Name">
                        <Input id="add-name" value={form.name} onChange={(e) => set("name")(e.target.value)} required />
                    </Field>
                    <Field id="add-email" label="Email">
                        <Input id="add-email" type="email" value={form.email} onChange={(e) => set("email")(e.target.value)} required />
                    </Field>
                    <Field id="add-designation" label="Designation">
                        <Input id="add-designation" value={form.designation} onChange={(e) => set("designation")(e.target.value)} />
                    </Field>
                    <Field id="add-role" label="Role">
                        <RoleSelect id="add-role" value={form.role} onChange={set("role")} />
                    </Field>
                    <Field id="add-password" label={`Temporary password (at least ${MIN_PASSWORD} characters)`}>
                        <Input id="add-password" value={form.password} onChange={(e) => set("password")(e.target.value)} minLength={MIN_PASSWORD} required autoComplete="new-password" />
                    </Field>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />} Add user
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function EditUserDialog({ user, onClose, onDone, isSelf }: { user: AdminUserRow | null; onClose: () => void; onDone: () => void; isSelf: boolean }) {
    const [form, setForm] = useState({ name: "", designation: "", role: "USER" });
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (user) setForm({ name: user.name, designation: user.designation, role: user.role });
        setError(null);
    }, [user]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setSaving(true);
        setError(null);
        try {
            const r = await updateUser(user.id, form);
            if (r.error) setError(r.error);
            else {
                toast.success(`${form.name.trim()} updated.`);
                onClose();
                onDone();
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Edit {user?.name}</DialogTitle>
                        <DialogDescription>{user?.email}</DialogDescription>
                    </DialogHeader>
                    <Field id="edit-name" label="Name">
                        <Input id="edit-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                    </Field>
                    <Field id="edit-designation" label="Designation">
                        <Input id="edit-designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
                    </Field>
                    <Field id="edit-role" label="Role">
                        <RoleSelect id="edit-role" value={form.role} onChange={(role) => setForm({ ...form, role })} disabled={isSelf && user?.role === "ADMIN"} />
                    </Field>
                    {isSelf && user?.role === "ADMIN" && <p className="text-xs text-muted-foreground">You cannot remove your own admin role.</p>}
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />} Save
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

function ResetPasswordDialog({ user, onClose, onDone }: { user: AdminUserRow | null; onClose: () => void; onDone: () => void }) {
    const [password, setPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        setPassword("");
        setError(null);
    }, [user]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!user) return;
        setSaving(true);
        setError(null);
        try {
            const r = await resetUserPassword(user.id, password);
            if (r.error) setError(r.error);
            else {
                toast.success(`Temporary password set for ${user.name}. They must change it at their next sign-in.`);
                onClose();
                onDone();
            }
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
            <DialogContent>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Reset password for {user?.name}</DialogTitle>
                        <DialogDescription>Set a temporary password and give it to them. They must change it at their next sign-in.</DialogDescription>
                    </DialogHeader>
                    <Field id="reset-password" label={`Temporary password (at least ${MIN_PASSWORD} characters)`}>
                        <Input id="reset-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={MIN_PASSWORD} required autoComplete="new-password" />
                    </Field>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />} Set password
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
