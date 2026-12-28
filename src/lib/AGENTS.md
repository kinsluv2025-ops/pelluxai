- Hosted-app email goes only via the `send-email` project function (every account to its own address only, capped, logged in `_email_log`); app-data rejects `_` tables so apps can't read reserved rows.
- Hosted-app live updates are data-free broadcasts on `app:<projectId>:<table>` after app-data writes; clients re-fetch so read rules apply.
- Each app can get its own isolated Postgres schema + NOLOGIN role (`appdb_*`), reached only by owner server functions via service-role `appdb_exec`, which switches to that role so app SQL cannot touch other schemas.
- Visitors reach isolated app databases only through `app-db`: owner-set per-table rules and explicit writable columns fail closed, protected fields are rejected, and approved identities are server-stamped before parameterized SQL, so table access never grants arbitrary field control.
- App scheduled jobs (`app_cron_jobs`) run from the shared per-minute bot-cron call and are claimed by moving `next_run_at` first, so overlapping cron calls can't run a job twice.
- Builds save streamed AI text to project_build_runs.live_text (~1s throttle); the chat polls it, so progress survives leaving the page.
- New projects generate as Vite+React+TS+Tailwind with src/lib/supabase.ts (localStorage fallback), since preview and publish compile React.
- Generated apps get a real Cloud backend only on demand (owner clicks Enable) via the Management API; ref/url/key live in project_secrets and the client file is rewritten when healthy, so idle projects cost nothing.
- Use the current server-function validator API without changing validation schemas; Vite native path resolution replaces only the deprecated paths plugin and preserves hosting/security plugins.
- GitHub authorization and token exchange share an exact app-origin allowlist; local port 8080 is development-only, so shared hosting suffixes cannot receive authorization codes.
- Custom-domain records are derived per project (CNAME apex/www → fallback.pelluxai.com, since A records to Cloudflare IPs hit Error 1000 on Cloudflare-run registrar DNS, + _pelluxai TXT = pellux_verify=<projectId>) by pelluxDnsRecords; verification requires both, so no stored hosting records are needed and unowned domains can't be claimed.
- Builds verify merged files before saving (missing local imports, then an E2B npm install + build when configured), feeding errors back for up to 2 repair passes; container failures or timeouts never block a build.
- Inline classic deferred project scripts at the end of the document in global scope, not inside ready callbacks, so HTML handlers and cross-file state work and nested startup listeners still run.
- Backend setup runs via owner-only `runBackendSetup`: each step is verified, new tables default to owner-only rules, and only secret names/presence are read, so setup never opens data or exposes keys.
- App admins are the verified project owner plus server-side EXTRA_APP_ADMINS per project; never browser-granted.

- Admin access requires a user_roles row plus the owner email in `admin-owner.ts`, checked server-side in lookupRoles, so stray role rows cannot open Admin.
- Browser UI and visitor correlation IDs use `createClientId` only inside effects or handlers, so older Safari works without randomUUID; credential generation stays cryptographic and server-side.
- Only verified server output writes assistant messages with the service client; caller saves and database writes allow user messages only, so forged model history cannot be persisted.
- Builder reply ratings persist in `reply_feedback` (owner-only RLS, one row per user+reply key) and are reviewed via admin-checked `adminReplyFeedback`; usage analytics use `window.__lovableEvents.track` at the handler, never a DB table.
- Creating shared-organization cloud backends requires the verified platform admin (owner email + ADMIN/SUPER_ADMIN role), not just project ownership, so users can't spend shared resources.

- General and Banner controls share ProjectDescriptionEditor; owner-triggered description drafts use the typed AI Gateway SDK and require explicit saving, avoiding automatic inference or page content changes.

- Project security check skips admin-role mentions only in `.sql`, `*.server.*` and `supabase/functions/` files; key patterns are flagged everywhere. Service-only tables carry a restrictive "No direct client access" policy.

- `projects.supabase_url/supabase_anon_key/sandbox_id/preview_url/published_url` are mirrors filled only by database triggers (from `project_secrets`, `sandboxes` and publish state); app code never writes them and `project_secrets` stays the source of truth, so browsers cannot spoof them.
- Browser accounts hold per-column write rights on `projects`: a new column is server-only until a migration grants it, and server-owned ones are listed in `project-fields.ts`, so a forgotten grant fails closed rather than exposing a field.
- Only the "Create empty project" path passes `starter: true` to seed `starter-template.ts`; imports and AI generation bring their own files, so starter files never mix into moved projects. Text for generated apps spells `import.meta` + `.env` in parts, because this app's build replaces the literal with Pellux's own values.

- Start-project previews swap server-only files, pure server-function files and handler-only routes for same-named stand-ins (preview-server-stubs.ts), mirroring what a real build strips; project files stay unchanged.
- Published-app addresses come only from `publishedAppUrl` in `site.ts` (`PUBLISH_DOMAIN`, gated by `PUBLISH_DOMAIN_LIVE`); while it is off they are `pelluxai.app/p/<link-name>` (`projectPageUrl`, mirrored by the `projects_runtime_fields` trigger), never pelluxai.com; forwarded hosts accept just single-level `<link-name>.pelluxai.app`, on either platform host. App code must not redirect bare/www pelluxai.app to pelluxai.com, because hosting already redirects .com to the primary .app domain.
- Owner-run apps in `OWNER_ONLY_SIGNUP_PROJECTS` accept a new project account only for the Pellux owner's email, enforced in `project-auth.server.ts` for password and social sign-up alike and failing closed, so strangers can't run bots on the shared runner.
- The trading runner cancels and status-checks only order ids it placed itself (tracked in the runner-managed `open_orders` setting, written only under the per-account `claim_bot_tick` lock and never from the browser), so an owner's hand-placed orders are never touched and the tracked list has one writer.
- A project whose saved connection file talks to its own outside service has its Pellux bot runner locked off (`bot-delegation.server.ts`: cron skips and stops it, start is refused, `/api/public/project-runner-guard` only reports it to a caller that service verifies; a signed-in app account can stop only its own runner, the project-wide stop belongs to cron), so two bots never trade one account.
- A copied control card compares its rewritten project ID with a split, never-rewritten owner ID; a copy enables Start/Stop only when the runner guard's `ownService` (no earlier project uses the same outside service address) is true, so a duplicate fails closed and cannot control the original's bot.
- Project duplication runs in the invoker-rights `duplicate_project` database function (owner check, descriptive fields only, original ID rewritten and the original's own cloud backend address/key stripped from files), so a copy is atomic and never inherits publishing, domains, keys, backend data or another owner's project.

- Purchases, generations, sandboxes, conversations, projects, usage, profiles and roles are owner-only at the database; Admin reads them solely through admin-checked server functions returning chosen columns, so admin sessions cannot pull private fields directly.

- Proxied LBank calls open a plain socket and run TLS 1.3 in app code (`subtls`, roots in `tls-roots.server.ts`) against `LBANK_PROXY_BASE`, because the hosting runtime's own TLS upgrade drops every link made through a proxy tunnel and api.lbkex.com has no TLS 1.3; only a tunnel that never opened is retried, so an order is never sent twice.
- Hosted-app browser code (the sign-in SDK, saved connection files and templates) calls the primary address from `PROJECT_PAGE_BASE` directly, never pelluxai.com or the lovable.app host: those only redirect, and browsers refuse redirected cross-site calls.
