"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MIN_PASSWORD } from "@/lib/user-admin";

/**
 * Shown over every page while the signed-in user still has a temporary password set by an
 * administrator (Admin → Users). It cannot be dismissed; signing out is the only other way out.
 */
export function ForcePasswordDialog() {
    const { data: session, status, update } = useSession();
    const router = useRouter();
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [confirm, setConfirm] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const mustChange = status === "authenticated" && (session?.user as { mustChangePassword?: boolean } | undefined)?.mustChangePassword === true;
    if (!mustChange) return null;

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        if (next !== confirm) return setError("The new passwords do not match.");
        if (next === current) return setError("Choose a password different from the temporary one.");
        setSaving(true);
        try {
            const res = await fetch("/api/user/password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ currentPassword: current, newPassword: next }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) return setError(data.message || "Could not change the password.");
            // update() with data is a POST, which runs the jwt callback with trigger "update": the account is
            // re-read at once and the flag, now cleared, leaves the session. (Without data it is a plain GET.)
            await update({});
            toast.success("Password changed.");
            router.refresh();
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open>
            <DialogContent showCloseButton={false} onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
                <form onSubmit={submit} className="grid gap-4">
                    <DialogHeader>
                        <DialogTitle>Set your own password</DialogTitle>
                        <DialogDescription>An administrator gave you a temporary password. Choose your own before you continue.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-1.5">
                        <Label htmlFor="fp-current">Temporary password</Label>
                        <Input id="fp-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} required autoComplete="current-password" />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="fp-new">New password (at least {MIN_PASSWORD} characters)</Label>
                        <Input id="fp-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={MIN_PASSWORD} required autoComplete="new-password" />
                    </div>
                    <div className="grid gap-1.5">
                        <Label htmlFor="fp-confirm">Confirm new password</Label>
                        <Input id="fp-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={MIN_PASSWORD} required autoComplete="new-password" />
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={() => signOut({ redirectTo: "/login" })}>
                            Sign out
                        </Button>
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="animate-spin" />} Change password
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
