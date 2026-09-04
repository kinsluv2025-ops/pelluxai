# Fix the missing Admin button

Your account is correctly set up: `kinsluv2025@gmail.com` is confirmed, not suspended, and holds the `SUPER_ADMIN` role in the database. So the role data is fine — the Admin link is disappearing somewhere between the server check and the screen.

Today the app decides whether to show the Admin entry from a single background call. If that call fails for any reason (expired token not attached, privileged server credentials unavailable in the preview runtime, a transient network error), the app treats it exactly like "you are not an admin": the link is silently hidden and no error is shown anywhere. That is why the button can vanish even though your role is correct.

## What I'll do

1. Reproduce it for real — sign in as your account in a headless browser, open a workspace page, and capture the exact result and any error returned by the admin-role check. This confirms the cause instead of guessing.
2. Stop failing silently. The role check will distinguish three states: "admin", "not admin", and "check failed". A failed check shows a small retry notice in the navigation instead of pretending you are not an admin.
3. Make the role check reliable. It will retry on transient failures, and it will report a clear reason (auth vs. server configuration) rather than a generic "Not authorized."
4. Add a safety net: opening `/admin` directly will always tell you why access was refused (not signed in, no role, or check failed), instead of a blank denial.
5. Verify end to end on mobile width (395px) and desktop that the Admin shield appears in the header and sidebar, and that `/admin` loads the dashboard.

## Technical notes

- `getMyAdminRoles` in `src/lib/admin.functions.ts` reads `user_roles` through the service-role client. `rolesFor` currently converts every database error into a thrown `Not authorized.`, which is indistinguishable from a legitimate empty-role result. It will return a typed result (`roles` plus an `error` reason) so callers can tell the difference.
- `src/routes/_authenticated/route.tsx` computes `isAdmin` as `(data?.roles.length ?? 0) > 0`, so an errored or still-loading query renders as non-admin with no feedback. It will pass an explicit status (`loading | admin | none | error`) into `AppShell`, with `retry` enabled on the query.
- `src/components/app-shell.tsx` renders the Admin link in both the desktop sidebar and the mobile header; it will additionally render a compact "Admin check failed — retry" affordance when the status is `error`.
- `src/routes/_authenticated/admin.tsx` will show the specific refusal reason instead of a generic error state.
- No database or policy changes: the `SUPER_ADMIN` row and the service-role-only `user_roles` policy stay exactly as they are.
