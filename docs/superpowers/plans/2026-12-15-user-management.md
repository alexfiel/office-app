# User Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin → Users becomes a full user manager (add, edit, reset password, disable/enable, audit).
**Architecture:** New User fields + `UserAuditLog`; pure rules in `lib/user-admin.ts` (tested); server actions in
`lib/actions/user-admin-actions.ts`; JWT callback refresh in `auth.ts`; UI rewrite of `components/admin-users-manager.tsx`.
**Tech Stack:** Next.js 16 server actions, Prisma/Postgres, next-auth v5 (JWT), bcryptjs, node:test via tsx.
**Spec:** `docs/superpowers/specs/2026-12-15-user-management-design.md`

## Global Constraints
- Every action: admin only (`role === "ADMIN"` read from the DB, not the token).
- Roles: USER, ADMIN, APPROVER, ISSUER, LIQUIDATOR, VALIDATOR. Password min 8 characters.
- No hard delete. Public sign-up unchanged.

## Review Focus
- Last active admin: disabling or demoting them is refused, even by another admin acting on them.
- Disabled user with a live session: signed out within ~60 s; cannot sign in again.
- Duplicate email differing only by case/spaces: refused.
- Password change from the forced dialog clears `mustChangePassword` so the dialog does not loop.
- Sign-up route still creates active users without forced change.

---

### Task 1: Rules, schema, sign-in enforcement
**Files:** Create `lib/user-admin.ts`, `lib/user-admin.test.ts`, migration `prisma/migrations/20261215000000_user_management/`;
modify `prisma/schema.prisma`, `auth.ts`, `app/api/user/password/route.ts`.
**Produces:**
- `User.isActive Boolean @default(true)`, `User.mustChangePassword Boolean @default(false)`;
  `model UserAuditLog { id cuid; userId String; actorId String?; action String; data Json?; createdAt now }` (index on userId, createdAt).
- `ROLES` const array; `type UserChange = { role?: Role; isActive?: boolean }`
- `checkUserChange(p: { actorId: string; targetId: string; targetRole: string; targetActive: boolean; change: UserChange; activeAdmins: number }): string | null`
- `validateNewUser(input: { name: string; email: string; designation: string; role: string; password: string }): { error: string } | { value: {name, email, designation, role, password} }`
- `needsRecheck(checkedAt: number | undefined, now: number): boolean` (60 000 ms)

- [ ] Tests (`lib/user-admin.test.ts`):
  - self-disable → `"You cannot disable your own account."`; self-demote from ADMIN → `"You cannot remove your own admin role."`
  - other admin, activeAdmins 1, disable → `"There must be at least one active administrator."`; demote → same
  - activeAdmins 2, disable other admin → null; change of a non-admin → null; enabling → null
  - validateNewUser trims, lower-cases email; rejects empty name, bad email, unknown role, 7-char password
  - needsRecheck: undefined → true; 59 999 ms → false; 60 000 → true
- [ ] Run `npm test` → FAIL (module missing)
- [ ] Implement; schema + migration SQL; `npx prisma generate && npx prisma migrate deploy`
- [ ] `auth.ts`: authorize rejects `!user.isActive`; returns `mustChangePassword`; jwt callback stores it and `checkedAt`,
  and when `needsRecheck` re-reads `{ isActive, role, name, designation, mustChangePassword }` — missing/inactive → `return null`;
  session exposes `mustChangePassword`.
- [ ] password route: also sets `mustChangePassword: false`.
- [ ] `npm test` PASS, `npx tsc --noEmit` clean; commit.

### Task 2: Server actions
**Files:** Create `lib/actions/user-admin-actions.ts`.
**Produces:** `listUsers(): Promise<{error?} | {users: AdminUserRow[], audit: AuditRow[]}>` where
`AdminUserRow = { id, name, email, designation, role, isActive, mustChangePassword, createdAt: string }`,
`AuditRow = { id, createdAt: string, action, userName, actorName, data }` (last 30);
`createUser(input)`, `updateUser(id, { name?, designation?, role? })`, `setUserActive(id, active: boolean)`,
`resetUserPassword(id, password)` — each `Promise<{ error?: string; success?: true }>`, admin re-read from DB,
safeguards via `checkUserChange` with `activeAdmins = count(role ADMIN, isActive)`, bcrypt cost 10, audit row per change
(actions: `user.created`, `user.updated` with changed fields, `user.disabled`, `user.enabled`, `user.password_reset`), `revalidatePath("/admin/users")`.
Prisma `P2002` on create → `"A user with this email already exists."`
- [ ] Implement; tsc + eslint clean; commit.

### Task 3: UI
**Files:** Rewrite `components/admin-users-manager.tsx`; create `components/force-password-dialog.tsx`; modify `components/page-shell.tsx`, `app/admin/users/page.tsx` (subtitle).
- [ ] Table per spec with search + role filter (client-side), status badge, "Must change password" hint, row menu (Edit, Reset password, Disable/Enable — confirm dialog for Disable). "You" tag on own row; own Disable hidden.
- [ ] Add user / Edit / Reset password dialogs (shadcn Dialog), errors shown inline, success toast.
- [ ] Recent changes list under the table.
- [ ] `ForcePasswordDialog`: client, uses `useSession()`; open and not closable when `session.user.mustChangePassword`; posts to `/api/user/password`; on success `update()` the session and `router.refresh()`. Rendered in `PageShell`.
- [ ] tsc, eslint, `npm test`; curl `/admin/users` → 307 to login (compiles); commit.
