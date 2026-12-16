<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Image editing uses an authenticated multipart `/api/edit-image` route so uploads and streamed previews bypass server-function serialization.
- Image-edit keep-alives stop before forwarding upstream bytes to avoid corrupting split SSE image events; completed images survive trailing transport errors without replaying a billed edit.
- Generation RPCs return short media references instead of inline image bytes; private gallery images load through an owner-authenticated raw HTTP route to stay below serialization limits without discarding saved outputs.
- Keep third-party AI and payment identifiers unchanged internally; customer-facing labels use Pellux branding, and payment button settings use dedicated credential slots.
- Reuse the shared Pellux AI logo component for visible branding; use the compact symbol only where horizontal space is constrained.
- Chat streams use a shared SSE reader and propagate cancellation to providers; completed replies are saved server-side, interrupted partial replies client-side, so Stop preserves received text.
- Project editor saves acknowledge explicit file snapshots and reconcile refetches only into clean drafts, so in-flight saves cannot discard newer typing.
- Stripe checkout validates secret credentials before use, permits a valid environment fallback, and never logs upstream error messages that may contain credentials.
- Compiled project previews retain opaque iframe isolation; blocked storage is bridged only from the current iframe to project-scoped workspace tab storage, surviving reloads without exposing workspace credentials, and unavailable browser locks are hidden.
- ghdtrading demo preview uses a virtual local-only client replacement, never modifying source files, backend authorization, published projects, or placing real trades.
- Imported React previews map browser-history routing to in-frame memory routing and load the project's Tailwind configuration before entry execution; this keeps srcdoc navigation and theme utilities working without changing source files.
- Per-project sign-in methods and owner Google OAuth keys live in a service-role-only table; secrets are never returned to the browser, and the SDK switches to the owner's Google flow only when both keys are saved.
- Project bot functions (bot-control, bot-tick, lbank-balance) are natively hosted at /api/public/project-fn/$projectId/$name, authenticated by PelluxAuth session tokens, with per-account data in service-role-only tables; original supabase/functions files in projects stay untouched so they can still be deployed as Edge functions.
- ghdtrading's saved frontend uses the PelluxAuth SDK invocation adapter for project-scoped bot calls, configuration and history; preview replaces that client with the existing isolated demo, so no workspace credentials or live orders enter demo mode.
- Imported project proxy displays use a display-only masking helper and password-type edit fields; masked addresses must never replace stored connection credentials.
- Myndely editor preview substitutes explicit local-only account, room and messaging modules; public compilation and imported source stay unchanged to avoid touching real accounts, broadcasts or payments.
- Keep /auth eager; early and route recovery share MODULE_LOAD_ERROR_PATTERN, including missing factories, with a persistent banner, cooldown and blocked-storage URL fallback.

- Cloud authentication emails use the managed auth email handler with all six action types; /lovable/ email routes bypass app redirects while retaining their own signature or API-key checks.
- Project verification-code sends must reject suppressed delivery as well as thrown send failures and delete unusable codes, so sign-up and sign-in never announce an unsent code.
- Domain marketplaces use project-scoped buyer sessions and server-validated project ownership for management; Stripe fulfillment atomically checks stored order amount, session and reservation before marking listings sold.
- Ghd trade 2 Admin settings load from and save to the live bot config only (no browser storage copies), so what the page shows is what the bot trades with.
- Project bots are scheduled only via /api/public/bot-cron, and every live trading step must first win the per-account claim_bot_tick database lock, so overlapping callers can never place duplicate orders.
- Static project HTML is made self-contained by the shared inline-assets helper in the editor preview, /p/ links and custom domains, because index.html is rendered alone and relative CSS/JS links would otherwise resolve against the host site.
- AI project builds and repairs reply in the shared plain-text file-block format (with JSON fallback) and see whole files when they fit, because large code inside JSON strings is often mis-escaped and cut-short context makes the AI rewrite files it thinks are broken.
- Project generation and changes enforce the shared persisted builder controls before inference or credit charging; project-key provider switches only control project-owned keys, separately from platform fallback.
- Admin coding key status returns presence only, not credential fragments; readiness and completed build activity are distinct from live provider verification.
- "Try to fix" error/security repairs are free only via the server-side daily `claim_free_fix` allowance and the shared free-fix prompt shape (Fast tier, no plan, length-capped), so free fixes can't be abused as free feature builds.
- Project API keys/secrets live in service-role-only `project_secrets`, listed only as masked previews to owners, so key values never reach the browser after saving.
- The OpenAI-compatible Pellux AI Gateway lives at /api/public/v1/{models,chat/completions}; src/server.ts rewrites ai.gateway.pelluxai.com/v1/* there so one key and one billing path serve both hosts.
- Published project HTML on shared Pellux hosts and unverified domains is served with an opaque-origin sandbox; only DNS-verified custom domains get `allow-same-origin`, so owner scripts can never reach Pellux AI or other projects' storage.
- Project code-protection flags live in `project_code_protection` (service-role writes, owner-verified server functions); published-page hardening is applied only inside renderPublishedHtml so preview stays unchanged.
- Imported-project security regression fixtures contain only repaired functions, not entire customer files; Luxmail rendering uses sanitized fragments and closed-list data actions so no inline handlers need sanitizer exceptions.
- Project-app admin access is decided server-side by the app-admin project function (verified project account whose email matches the Pellux project owner); the page only hides admin UI, and payment settings accept public keys only, so admin can never be unlocked from the browser.
- Long videos are built as a series of provider-sized clips sharing a seriesId in generation metadata, each charged as one video; the studio plays them back to back because the server runtime cannot join video files.
- Video rate-limit deferrals return retryAfterMs before charging; the studio waits and retries only that part, never ambiguous provider or transport failures, to avoid duplicate charges.
- Projects without their own database (e.g. Isokan African) store app data in service-role-only `project_app_rows` through the `app-data` project function, with read/write rules decided server-side in `app-data.server.ts`, so moved apps keep working without exposing other accounts' private rows.
- Project media files go through /api/public/project-storage/$projectId/<bucket>/<path> (S3/R2 when Admin storage keys are set, private Cloud bucket otherwise); members may only write under their own account-id folder.
- Voice provider failures return handled 503 JSON after refunding credits, never 502, so preview gateway diagnostics do not misclassify a rejected provider key as a pre-handler crash.
- Fast builds hold the top micro-credit price, then settle to change size; fractions live in profiles.credit_carry so integer balance columns stay unchanged.

- Builder text tries own OpenAI/Gemini/Grok keys before gateway (not when Claude chosen) to avoid gateway stalls.
- VibeSave videos stream with progress and auto-save from memory on Android/desktop; iPhone/iPad use the share sheet or a separate server-attachment tab so the original page stays open. History is recorded only after the file arrives.
- VibeSave X downloads omit referrers and fall back to a streamed public MP4 endpoint restricted to video.twimg.com, validating every redirect to prevent arbitrary URL fetching.

- VibeSave information pages are plain-text source data in project_files, edited through owner-verified app-admin actions with bounded input and optimistic conflict checks; mandatory privacy disclosures render separately so editing cannot erase them.
- VibeSave Tikmate media uses the attachment fallback when browser CORS blocks its first hop; only the exact validated Tikmate path and fixed CDN token/id redirect are fetched, never arbitrary hosts.

- VibeSave visible ad formats remain in revocable sandboxed frames with bounded, dismissible surfaces; legacy networks default to background so visibility never grants access to app accounts.

- VibeSave image-banner analytics count one loaded, 50%-visible one-second display and one trusted link click per display UUID; frames verify message source, reports are deduplicated in service-only storage, and owner-only comparisons use database aggregation, never Admin sample executions. Device categories are anonymous and approximate, fixed at impression time; legacy displays remain Unknown, and device/placement totals derive from the same grouped rows.

- VibeSave image-banner slots stay hidden until image readiness; authenticated frame failure messages remove failed slots after snippet fallbacks finish, without altering frequency caps.
- VibeSave Adsterra Admin checks use opaque no-popup frames, source/ID verification and 15-second cleanup; Loaded means script download only, while per-unit links open Adsterra Statistics for placement filtering.

- Browser compilation preserves imported HTTPS media and asset-pointer objects to prevent missing transferred images/videos.
- The project security check skips admin-role mentions only in `.sql`, `*.server.*` and `supabase/functions/` files (never sent to browsers); real key patterns are still flagged everywhere, and internal service-only tables carry an explicit restrictive "No direct client access" policy.
