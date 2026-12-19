- Hosted-app email goes only via the `send-email` project function (every account to its own address only, capped, logged in `_email_log`); app-data rejects `_` tables so apps can't read reserved rows.
- Hosted-app live updates are data-free broadcasts on `app:<projectId>:<table>` after app-data writes; clients re-fetch so read rules apply.
- Each app can get its own isolated Postgres schema + NOLOGIN role (`appdb_*`), reached only by owner server functions via service-role `appdb_exec`, which switches to that role so app SQL cannot touch other schemas.
- Visitors reach isolated app databases only through `app-db`: owner-set per-table rules and explicit writable columns fail closed, protected fields are rejected, and approved identities are server-stamped before parameterized SQL, so table access never grants arbitrary field control.
- App scheduled jobs (`app_cron_jobs`) run from the shared per-minute bot-cron call and are claimed by moving `next_run_at` first, so overlapping cron calls can't run a job twice.
- Builds save streamed AI text to project_build_runs.live_text (~1s throttle); the chat polls it, so progress survives leaving the page.
- New projects generate as Vite+React+TS+Tailwind with src/lib/supabase.ts (localStorage fallback), since preview and publish compile React.
- Generated apps get a real Cloud backend only on demand (owner clicks Enable) via the Management API; ref/url/key live in project_secrets and the client file is rewritten when healthy, so idle projects cost nothing.
- Video pages/tools share video-jobs.server.ts for charging and owner-scoped reads; the existing authenticated cron polls only, never resubmits failed or slow jobs, preventing duplicate billing.
- Completed videos are archived under owner-scoped private storage keys before completion is saved; signed playback rechecks the generation and streams stored bytes so provider expiry cannot break new results.
- Media starts use synchronous event guards; video status reads have a shared cooldown and long-video playback requires consecutive completed parts, preventing duplicate requests, realtime feedback loops and skipped clips.
- Annual domain billing snapshots prices at reservation, discounts only the first yearly invoice and reads current Stripe state for signed events; registrar renewal remains separate and automatic ownership transfer is skipped, preventing stale billing updates and duplicate renewal responsibilities.
- Custom-domain verification requires configured hosting proof and matching routing; empty proof lists must fail closed to protect authenticated origins.
- GetDomain auth recovery replaces only its marked script section from the shared template; preserve other customer code and reject missing markers to avoid destructive repairs.
- Domain transfer-request notices derive the recipient from the marketplace owner and contact details from the authenticated account; fixed-template sends use request-ID deduplication and cannot invalidate the saved request.
- Use the current server-function validator API without changing validation schemas; Vite native path resolution replaces only the deprecated paths plugin and preserves hosting/security plugins.
- GitHub authorization and token exchange share an exact app-origin allowlist; local port 8080 is development-only, so shared hosting suffixes cannot receive authorization codes.
- Custom-domain records are derived per project (CNAME apex/www → fallback.pelluxai.com, since A records to Cloudflare IPs hit Error 1000 on Cloudflare-run registrar DNS, + _pelluxai TXT = pellux_verify=<projectId>) by pelluxDnsRecords; verification requires both, so no stored hosting records are needed and unowned domains can't be claimed.
- Builds verify merged files before saving (missing local imports, then an E2B npm install + build when configured), feeding errors back for up to 2 repair passes; container failures or timeouts never block a build.
- Inline classic deferred project scripts at the end of the document in global scope, not inside ready callbacks, so HTML handlers and cross-file state work and nested startup listeners still run.
- Backend setup runs via owner-only `runBackendSetup`: each step is verified, new tables default to owner-only rules, and only secret names/presence are read, so setup never opens data or exposes keys.
- App admins are the verified project owner plus server-side EXTRA_APP_ADMINS per project; never browser-granted.

- Project domain resale (`domain-resale.server.ts`) stores settings/orders in service-role-only `project_secrets`; checkout re-quotes server-side, the signed webhook re-reads the Stripe session, claims the order by compare-and-swap, re-checks availability, registers once with the owner's Namecheap and auto-refunds only on a clear refusal, so payments never double-register or silently keep money.
- Cloudflare for SaaS uses provider_credentials kind `cloudflare_saas` (token in api_key, zone id in base_url, super-admin writes, verified against the zone before saving); hostname creation happens only after Check DNS confirms ownership and routing, never on domain save, so arbitrary domains cannot consume hosting resources.
- Admin access requires a user_roles row plus the owner email in `admin-owner.ts`, checked server-side in lookupRoles, so stray role rows cannot open Admin.
- Admin Visitors reads service-role-only `site_visits`, filled by the anonymous `/api/public/visit` beacon (country from edge header), so no third-party analytics key is needed.
- Browser UI and visitor correlation IDs use `createClientId` only inside effects or handlers, so older Safari works without randomUUID; credential generation stays cryptographic and server-side.
- Only verified server output writes assistant messages with the service client; caller saves and database writes allow user messages only, so forged model history cannot be persisted.
- Project Google start and callback share the exact platform-origin allowlist, so request hosts cannot redirect authorization codes elsewhere.
- Domain checks use owner-saved hosts, bounded HTTPS probes and project response headers; no off-host redirects or DNS changes.
- Builder reply ratings persist in `reply_feedback` (owner-only RLS, one row per user+reply key) and are reviewed via admin-checked `adminReplyFeedback`; usage analytics use `window.__lovableEvents.track` at the handler, never a DB table.
- Creating shared-organization cloud backends requires the verified platform admin (owner email + ADMIN/SUPER_ADMIN role), not just project ownership, so users can't spend shared resources.

- Customer domains go live through one zone-wide `*/*` Worker route to `pellux-custom-domains` (re-ensured on every hostname check), never per-domain routes, so new domains serve as soon as Cloudflare activates them.

- Published project share metadata is applied only in renderPublishedHtml; public share images require is_published and expose saved banners/icons only, so private generation media stays private.
- General and Banner controls share ProjectDescriptionEditor; owner-triggered description drafts use the typed AI Gateway SDK and require explicit saving, avoiding automatic inference or page content changes.
- App HTTP jobs re-resolve their host before each run, require only public addresses and never follow redirects, so saved targets cannot reach private services.
- On a project's own address, sitemap.xml and robots.txt come from the project via `project-sitemap.ts`: a saved sitemap is served only when every page is on that address, and foreign Sitemap lines are re-pointed, so search engines never see the platform's pages there.

- Project security check skips admin-role mentions only in `.sql`, `*.server.*` and `supabase/functions/` files; key patterns are flagged everywhere. Service-only tables carry a restrictive "No direct client access" policy.
- Hosted apps with their own accounts backend get live passes from `/api/public/project-live/$projectId` (`project-live.server.ts`): the member's session and room rights are checked with that backend using the member's own token, so pages never hold a developer key and cannot self-grant broadcast rights.

- `projects.supabase_url/supabase_anon_key/sandbox_id/preview_url/published_url` are mirrors filled only by database triggers (from `project_secrets`, `sandboxes` and publish state); app code never writes them and `project_secrets` stays the source of truth, so browsers cannot spoof them.
- Browser accounts hold per-column write rights on `projects`: a new column is server-only until a migration grants it, and server-owned ones are listed in `project-fields.ts`, so a forgotten grant fails closed rather than exposing a field.
- Only the "Create empty project" path passes `starter: true` to seed `starter-template.ts`; imports and AI generation bring their own files, so starter files never mix into moved projects. Text for generated apps spells `import.meta` + `.env` in parts, because this app's build replaces the literal with Pellux's own values.

- Start-project previews swap server-only files, pure server-function files and handler-only routes for same-named stand-ins (preview-server-stubs.ts), mirroring what a real build strips; project files stay unchanged.
- Published-app addresses come only from `publishedAppUrl` in `site.ts` (`PUBLISH_DOMAIN`, gated by `PUBLISH_DOMAIN_LIVE`); forwarded hosts accept just single-level `<link-name>.pelluxai.app`, and bare/www pelluxai.app redirect to pelluxai.com, so the main site and sign-in stay on one origin.
- Owner-run apps in `OWNER_ONLY_SIGNUP_PROJECTS` accept a new project account only for the Pellux owner's email, enforced in `project-auth.server.ts` for password and social sign-up alike and failing closed, so strangers can't run bots on the shared runner.
- The trading runner cancels and status-checks only order ids it placed itself (tracked in the runner-managed `open_orders` setting, written only under the per-account `claim_bot_tick` lock and never from the browser), so an owner's hand-placed orders are never touched and the tracked list has one writer.
- A project whose saved connection file talks to its own outside service has its Pellux bot runner locked off (`bot-delegation.server.ts`: cron skips and stops it, start is refused, `/api/public/project-runner-guard` confirms it to a caller that service verifies), so two bots never trade one account.
