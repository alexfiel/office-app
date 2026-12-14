// lib/user-admin.ts
//
// Pure rules for Admin → Users (no database), so they can be tested on their own.
// The server side is lib/actions/user-admin-actions.ts.

export const ROLES = ["USER", "ADMIN", "APPROVER", "ISSUER", "LIQUIDATOR", "VALIDATOR"] as const;
export type RoleName = (typeof ROLES)[number];

export const MIN_PASSWORD = 8;
/** How often a signed-in session re-reads its account (disabled, role changed). */
export const RECHECK_MS = 60_000;

export type UserChange = { role?: string; isActive?: boolean };

/**
 * Why a change to an account is refused, or null when it is allowed: an admin cannot disable or
 * demote themselves, and there must always be at least one active administrator.
 */
export function checkUserChange(p: {
    actorId: string;
    targetId: string;
    targetRole: string;
    targetActive: boolean;
    change: UserChange;
    /** Active ADMIN accounts now, the target included when it is one. */
    activeAdmins: number;
}): string | null {
    const disabling = p.change.isActive === false && p.targetActive;
    const demoting = p.change.role !== undefined && p.change.role !== "ADMIN" && p.targetRole === "ADMIN";
    if (p.actorId === p.targetId) {
        if (disabling) return "You cannot disable your own account.";
        if (demoting) return "You cannot remove your own admin role.";
    }
    const losesActiveAdmin = p.targetRole === "ADMIN" && p.targetActive && (disabling || demoting);
    if (losesActiveAdmin && p.activeAdmins <= 1) return "There must be at least one active administrator.";
    return null;
}

export function validPassword(password: string): string | null {
    return password.length >= MIN_PASSWORD ? null : `The password must have at least ${MIN_PASSWORD} characters.`;
}

export function isRole(role: string): role is RoleName {
    return (ROLES as readonly string[]).includes(role);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateNewUser(input: { name: string; email: string; designation: string; role: string; password: string }):
    | { error: string }
    | { value: { name: string; email: string; designation: string; role: RoleName; password: string } } {
    const name = input.name.trim();
    const email = normalizeEmail(input.email);
    const designation = input.designation.trim();
    if (!name) return { error: "Enter a name." };
    if (!EMAIL.test(email)) return { error: "Enter a valid email address." };
    if (!isRole(input.role)) return { error: "Unknown role." };
    const bad = validPassword(input.password);
    if (bad) return { error: bad };
    return { value: { name, email, designation, role: input.role, password: input.password } };
}

export function needsRecheck(checkedAt: number | undefined, now: number): boolean {
    return checkedAt === undefined || now - checkedAt >= RECHECK_MS;
}

/** Emails are stored trimmed and lower-cased. */
export function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
}

/**
 * The account to sign in: the exact email first (older accounts may have capitals), otherwise the
 * single case-insensitive match. Several matches sign in nobody rather than guess.
 */
export function loginCandidate<T>(exact: T | null, insensitive: T[]): T | null {
    if (exact) return exact;
    return insensitive.length === 1 ? insensitive[0] : null;
}

export type SessionAccount = { isActive: boolean; role: string; name: string; designation: string; mustChangePassword: boolean };

/**
 * Brings a session token up to date with its account, at most once a minute unless forced (the page
 * asked, e.g. after a password change). A disabled or deleted account ends the session (null); a
 * database error keeps the token as it is and tries again next time.
 */
export async function refreshToken<T extends Record<string, unknown>>(
    token: T,
    opts: { now: number; force: boolean; load: (id: string) => Promise<SessionAccount | null> }
): Promise<T | null> {
    if (typeof token.id !== "string") return token;
    if (!opts.force && !needsRecheck(token.checkedAt as number | undefined, opts.now)) return token;
    let account: SessionAccount | null;
    try {
        account = await opts.load(token.id);
    } catch {
        return token;
    }
    if (!account || !account.isActive) return null;
    return {
        ...token,
        role: account.role,
        name: account.name,
        designation: account.designation,
        mustChangePassword: account.mustChangePassword,
        checkedAt: opts.now,
    };
}
