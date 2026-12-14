# User management screen — design

## Intent
Administrators manage office-app accounts in one place (Admin → Users): add staff, edit them, reset
passwords, and cut off people who leave without losing the records they made.

## Goals
- Table: name, email, designation, role, status (Active / Disabled), joined; search (name/email/designation) and role filter.
- **Add user** dialog: name, email, designation, role, temporary password (min 8). The user must change it at first sign-in.
- Row actions: **Edit** (name, designation, role), **Reset password** (new temporary password, must change again),
  **Disable / Enable**. Disabled users cannot sign in; existing sessions end within a minute. No hard delete.
- Safeguards: an admin cannot disable or demote themselves; there is always at least one active ADMIN.
- Every change recorded in `UserAuditLog` (who, what, when), shown as "Recent changes" under the table.

## Non-goals
- Closing public sign-up (unchanged).
- Email invitations, password-strength meters, 2FA.

## Approaches
- **A. Server actions + new User fields (`isActive`, `mustChangePassword`) + `UserAuditLog`; JWT callback re-reads
  the user at most once a minute** — chosen. Disabling and role changes take effect without waiting for the 30-day JWT.
- B. Keep the `/api/admin/users` REST route and extend it — more boilerplate, same result.
- C. Switch sessions to the database strategy — large change to every sign-in; rejected.

## Builder's calls
- Forced password change: a blocking dialog in `PageShell` (every signed-in page in the frame) when the session says
  `mustChangePassword`; it uses the existing `/api/user/password` route, which then clears the flag.
- Safeguard rules are one pure, tested function.
- Emails are trimmed and lower-cased on create; duplicates rejected.
