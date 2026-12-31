## VibeSave gradual frameless restoration
- [x] Owner confirmed VibeSave stayed open on their phone after the recovery fix.
- [x] Restore only HilltopAds floating styling; retain iframe loading, size, sandbox and close control.
- [x] Isolated WebKit/Chromium checks confirm transparent HilltopAds surface, unchanged other frames, dismissal and one load; 15 regression tests and build pass. Real-ad Chromium check passes; longer real-ad WebKit check became unresponsive, so physical-phone stability remains unconfirmed.
- [x] Owner confirmed the phone stayed open with HilltopAds frameless (31 Dec). Vibesave in-push made frameless the same way; live Chromium phone-size check passes (both transparent, Social Bar still framed, close works, one load).
- [x] Owner confirmed the in-push step stayed open; Adsterra Social Bar restored with the same styling-only change, retaining iframe loading, size, sandbox and close control.
- [x] All 21 related regression checks and the live 390px Chromium check pass: all three surfaces are transparent, every close control works, and the page loads once without a reload loop.
- [ ] Owner confirms the final Adsterra Social Bar step on their phone.

## Giftedone clear active-trade button
- [x] Replace the small switch with Turn ON / Turn OFF and distinguish saved state from unsaved selection; preserve limits and bot state.
- [x] Update only Ghdtrade one's saved card; no-exchange 390px/1280px checks pass for both buttons, no writes on selection, explicit saving, validation, rejected confirmation, failed reads and no overflow.

## Duplicate original-project safety
- [x] Rolled-back synthetic fixtures pass: original project, files and running flag unchanged; copy unpublished with no accounts/bot state and its own runner-guard ID. No live project or bot changed.
- [x] Dialog explicitly distinguishes safe duplication from copied controls that still target the same outside bot. Nine regression tests and build pass.

## Giftedone order and booking limits
- [x] Add original-account limits card with saved/default status, validation and explicit confirmed saves; preserve existing trading settings. Saved two Giftedone files after restore point 16; the public page serves the card and opens to sign-in.
- [x] 27 related tests pass; 390px/1280px isolated checks cover invalid bounds, declined confirmation, rejected/partial saves, reload persistence, preserved edits, failed reads and no bot actions. Tested template matches saved card apart from final newline; Admin differs only by requested import/card.
- [ ] Owner signs in to original Giftedone Admin to confirm actual saved limits and original-service saving. No original account settings or trades changed in the checks.

# Pellux AI roadmap

## Giftedone saved-credential status
- [x] Restore original-service saved-key status in Admin; show presence only, keep replacement fields empty, and distinguish unreadable settings from absent keys. Restore point saved before changing three app files.
- [x] Fourteen regression tests pass; three saved modules compile. Isolated actual Admin checks at 390px/1280px cover saved/partial/absent/error states, recovery and reload without writes or bot actions.
- [x] Owner can reveal each saved key from the card with Show/Hide; hidden by default and only the opened key appears. 6 status tests and 9 connection tests pass, the live page serves the new card, and a phone-sized browser check confirms Show then Hide. Restore point saved as version 15.
- [ ] Owner signs in to Giftedone Admin to confirm their real saved-credential status; isolated checks use simulated original-service responses, not the owner's session.

## Unified project integrations
- [x] Consolidate project connection controls under Integrations; keep private platform setup in Admin.
- [x] Owner-signed-in 390px/1280px checks pass for hub tabs, OAuth settings, secrets, GitHub, payments/API help, menu and settings shortcuts; 11 safe permission tests and build pass. No credentials saved or external services connected.

## Giftedone home page like the Lovable version
- [x] Restore original Lovable home page layout, dark teal palette and order-price panel; remove the unused second connection scripts. Private sample-data checks pass at 390px and 1280px, including empty reports and no sideways scrolling; original bot controls and original-service client retained.
- [x] Home page shows only real bot reports (dashes when none), the original bot's status/start/stop card and a Refresh button; made-up prices, order book and badges removed, and the unused second sign-in script dropped. Restore point saved as version 13.
- [x] Checked at 390px and 1280px on a private copy with sample reports: real prices shown, empty state shows dashes, opening the page never starts or stops a bot; the live address opens to sign-in without errors.
- [ ] Owner signs in with the original Giftedone account to confirm real live numbers; account verification is not covered by the private sample-data checks.

## Giftedone original-service reconnection
- [x] Owner selected Option A. Restore the original account/client connection; retain saved Pellux credentials privately and stop its separate runner.
- [x] Replace incompatible Pellux-only Admin controls with original-service status/start/stop controls, requiring confirmation before real trading starts.
- [x] Saved client/controls match templates (apart from final newline); five safety tests pass, original sign-in opens on localhost and the public Pellux address, and the original status endpoint rejects unsigned requests. Pellux runner verified stopped.
- [ ] Original-account sign-in and live trading confirmation require the owner's original Giftedone account; no original bot was started here.

## Giftedone Webshare proxy
- [x] Add dedicated masked proxy rotation without re-saving LBank keys; keep stopped-bot enforcement.
- [x] 50 safety tests and phone/desktop isolated rotation checks pass; saved Giftedone card matches the tested template. Pellux AI publication requested; site returns HTTP 200, deployed version unconfirmed.
- [ ] Owner enters fresh Webshare credentials in Giftedone Admin and runs the real LBank check; no saved trading/proxy configuration was returned for this project during this check.
- [x] Add masked account-scoped proxy setup and no-order LBank connection check; keep saved passwords server-only and reject private endpoints.
- [x] 12 proxy tests and 37 runner tests pass; phone/desktop controls cover masking, save/reload, rejection, disabling and no-order checks with simulated responses. Saved card matches the tested template; unsigned API reads return 401.
- [ ] Owner stops bot, saves fresh proxy credentials and checks LBank after Pellux AI publication; no credentials or trading actions supplied by this change.

## VibeSave iPhone social saves
- [x] Add bounded CDN attachment support and social identifiers; preserve no-blob iPhone saves and original page.
- [x] Saved saver matches template by hash; 94 regression tests and simulated phone/desktop social downloads pass. Real X attachment bytes verified.
- [ ] Physical iPhone Photos/Files confirmation requires the owner's device; platform server changes require publishing Pellux AI.

## Combined domain publishing
- [x] Put publish/republish and combined Save domain & publish in Settings → Domains; explain project .app addresses and retain separate DNS/SSL readiness.
- [x] Verified 19 tests covering combined success, save rejection, partial failure and shared-host isolation; owner-signed-in settings checked at 390px and 1280px without live writes. Build OK.
- [ ] Enable .app links only after wildcard hosting is verified; public my.pelluxai.app currently returns HTTP 403.

## Ghdtrade one automatic range
- [x] Set account-initialization defaults to Auto Price Range on with a 2% band for Ghdtrade one only; preserve manual limits, explicit saved settings and the older bot.
- [x] Verified 37 trading tests, including 2% persistence, concurrent saves, preserved manual limits and unchanged older bots; build OK. No real orders or bot starts.
- [ ] Activate in the owner's live account after Pellux AI publication and owner sign-in; no account exists in this project yet.

## Myndely live video
- [x] Myndely's Go Live, watching, private calls and guest seats ask Pellux Live for passes after the member's Myndely sign-in and room rights are checked; Myndely republished.
- [x] Real test broadcast to Pellux Live with a simulated camera and microphone: a second browser received picture and sound, and a watch-only pass could not broadcast.
- [ ] Owner will test their existing account on myndely.live: sign in, enable camera and microphone, start Go live, and confirm picture and sound on a second signed-in device. Await the owner's result; no further test registration or password changes.

## LuxMail domain removal
- [x] Add confirmed, account-scoped domain-list removal without deleting DNS, mailboxes or provider setup.
- [x] Test verification, copy, cancel, successful removal, failures and reload on 390/1280px isolated real controls; sync saved LuxMail controls with a hash-guarded update.
- [ ] Publish Pellux AI to activate the removal action and verify owner-signed-in live controls; requires publication and the owner’s LuxMail session.

## VibeSave duplicate-code warnings
- [x] Warn both cards about repeated ad snippets, script addresses and verification meta tags, including formatting and attribute-order differences; keep intentional saves available and pause duplicate AdSense quick setup for review.
- [x] Sync the saved VibeSave Admin without changing its ad list; 55 related tests and phone/desktop browser checks pass, and the live vibesave.xyz module serves every new warning and the quick-setup safeguard.
- [ ] Verify the owner's signed-in VibeSave Admin session; that session is unavailable here.

## Fresh HilltopAds scripts
- [x] Replace only the first HilltopAds card with the owner-supplied complete script; confirmed served by vibesave.xyz and loaded using its published monitor with a normal browser identity and real provider responses.
- [x] Replace the second card with the owner-supplied complete code; both fresh scripts are served by vibesave.xyz and the second published monitor reports Loaded with real provider responses and a normal browser identity.
- [ ] Verify the owner’s signed-in Admin and full visitor flow; direct automated site check encountered Cloudflare challenge errors. HTTP 404 with automated identities alone does not prove broken HilltopAds code; both prior scripts returned 200 with a normal browser identity. Loading does not prove paid impressions or revenue.

## VibeSave Adsterra monitoring
- [x] Add Admin → Ads cards for each Adsterra Placement ID with automatic isolated load checks, retry, Off/Failed/Timed out states, and impressions/earnings Statistics links.
- [x] Sync the saved VibeSave Admin page; 45 related tests pass, phone/desktop checks cover success/failure/retry/Off/report links, and both real provider scripts return 200 with no popups or page errors. Loaded does not claim ad delivery or revenue.
- [ ] Verify the dashboard in the owner's signed-in VibeSave Admin session; isolated checks used the same saved component because that session is unavailable here.

## VibeSave Adsterra
- [x] Saved both owner-supplied scripts on home, results and download views; preserved all four existing networks.
- [x] Live Chromium confirmed both scripts return 200, the Popunder frame stays hidden and the Social Bar surface can be dismissed; 39 related tests pass. No advertiser creative or paid impression was confirmed; the owner must check Adsterra reports with real traffic.

## VibeSave empty image banners
- [x] Hide the slot until an image loads and remove it after the hosted image and fallback both fail; synced saved VibeSave code.
- [x] Verified hosted success, fallback success, total failure and isolated-frame message checks in Chromium; live vibesave.xyz removes the full slot when both image requests are blocked.

## VibeSave same-domain referral image
- [x] Store an unchanged hosted GIF copy, preserving the referral link and six-hour cap.
- [x] Verify the unchanged 728×90 image through the local domain and the actual live fallback in Chromium; six-hour rules remain unchanged.
- [ ] Publish Pellux AI to make the new hosted asset available on vibesave.xyz; requires the owner to publish.

## VibeSave banner breakdowns
- [x] Group banner impressions, clicks and CTR by anonymous device category and page placement, preserving old records as Unknown.
- [x] Sync the saved Admin and reporting client; 42 tests pass, with isolated phone/tablet/desktop checks covering device capture, placement groups, CTR, reporting periods, retry and empty states.
- [ ] Publish Pellux AI to activate live breakdown reporting; owner-session and real visitor reports remain unverified.

## VibeSave per-banner analytics
- [x] Count loaded, viewable image-banner impressions and genuine link clicks without tracking Admin samples.
- [x] Add owner-only per-banner impressions, clicks and click-through rate with 7/30/90-day comparisons.
- [x] Sync saved VibeSave files; verify deduplication and owner-only guards with tests and phone/desktop isolated UI checks for impression/click events, six-hour suppression, periods, retry and empty states.
- [ ] Publish Pellux AI to activate the shared reporting endpoint; real visitor statistics and the owner’s live Admin session remain unverified.

## VibeSave image banner frequency
- [x] Add linked image-banner detection, Add image banner, and per-ad interval controls; keep existing ads unchanged.
- [x] Save the supplied referral banner with a six-hour cap and sync Admin/display files.
- [x] Verify the real GIF and link, first display, dismissal, reload/view suppression, six-hour expiry, and add/edit/save controls in isolated phone/desktop screens; 33 tests pass.
- [ ] Publish Pellux AI to activate shared frequency normalization for future Admin saves; owner-authenticated live-page behavior not checked.

## VibeSave custom ad preview testing
- [x] Add a bounded 240–1920px custom viewport width and top/within-content/bottom sample locations to each detected ad preview; keep preview choices separate from saved placements.
- [x] Sync the saved VibeSave Admin screen and verify all presets, 515px custom layouts, width limits and every location; 18 browser checks, 23 ad tests and template build pass with no overflow, page errors or advertiser requests.

## VibeSave responsive ad previews
- [x] Add per-preview phone (360px), tablet (768px) and desktop (1280px) sample viewports and sync the saved VibeSave Admin screen.
- [x] Verify all nine format/device combinations at phone and desktop Admin sizes with no overflow, page errors or advertiser requests; 23 existing ad tests and the template build pass.

## VibeSave ad format previews
- [x] Add per-network Check & preview controls with inert Popunder, In-Page Push and Banner sample layouts; never execute advertiser code in Admin.
- [x] Return provider-detected formats with draft checks, warn about display mismatches, and sync the saved VibeSave Admin screen.
- [x] Twenty-three validation/configuration tests pass; phone checks cover all previews, closing, mismatch warnings, no overflow, no page errors and zero advertiser requests. Owner-session verification was unavailable, so isolated account responses were used.
- [ ] Publish Pellux AI to activate detected-format preview data on the live Admin service, then verify with the owner's VibeSave session.

## VibeSave ad script validation
- [x] Detect Popunder, In-Page Push and Banner code from snippets and downloaded provider scripts; check bounded public HTTPS script URLs with safe redirect handling.
- [x] Block unsafe, unreachable or non-script URLs and format/display mismatches before saving; show checker errors in the saved VibeSave Admin screen.
- [x] Twenty-two validation/configuration tests and isolated phone UI checks passed for successful results and a rejected HTTP 404 save; no live settings were changed by tests.
- [ ] Publish Pellux AI to activate the shared live validation service, then verify with the owner's VibeSave session. Workspace DNS-over-HTTPS resolvers were unavailable, so real provider probing remains unverified here.

## VibeSave visible ads
- [x] Add isolated In-Page Push/banner display controls and sync saved app files.
- [x] Verify display and dismissal at 390/1280px with isolated ad content; 15 save/configuration tests pass.
- [ ] Publish Pellux AI to preserve display selections through live Admin saves; actual HilltopAds creative delivery requires a matching approved zone and real visitor verification.

## VibeSave ad placements and configuration checks
- [x] Add owner-only per-network placement controls for homepage, search results and download states.
- [x] Add publisher ID, duplicate ads.txt, verification-tag and snippet checks; update the saved VibeSave app and shared templates.
- [x] Verify 47 regression tests, unauthenticated rejection, the public placement flow and isolated Admin controls on phone/desktop; repair existing Admin header/table overflow.
- [ ] Publish Pellux AI to activate the new live Admin save/check service, then verify with the owner's VibeSave session; isolated checks did not change live settings.

## VibeSave editable information pages
- [x] Add owner-only Privacy Policy, About and Contact Us editing in Admin and apply it to the saved VibeSave app.
- [x] 71 regression tests pass; phone/tablet Admin controls and save feedback checked with isolated responses, and all three public pages checked live. Repaired preview prepares the real 3,579,831-byte TikTok MP4 for native sharing without navigation; Safari sheet simulated, not physical.
- [ ] Publish the new Admin actions and Tikmate file fallback, then verify the repaired live saving; the existing published resolver is confirmed working.
- [ ] Confirm Photos/Files saving on a physical iPhone Safari; requires the owner’s device. Owner-authenticated Admin saving was not checked because the requesting user has no matching app session.

## TikTok lookup reliability
- [x] Add independent Tikmate resolution with existing backups and bounded TikTok-only redirects.
- [x] Verify 16 tests and the supplied video through the server; full 3,579,831-byte H.264/AAC MP4 confirmed.
- [x] Published TikTok lookup on pelluxai.com returns the supplied link; downloaded and validated 3,579,831-byte H.264/AAC MP4 with an iPhone browser identity.

## VibeSave branded X attachments
- [x] Keep X attachment downloads on the visitor's domain; binary attachment delivery verified against the real video locally, 56 regression tests pass.
- [x] Supplied X post saved 13,808,371 bytes on live vibesave.xyz with an iPhone browser identity, without another page; ffprobe confirms H.264/AAC, 720×1280, 59.443 seconds. Local and live file bytes match.
- [ ] Publish Pellux AI to activate binary attachment headers on the live endpoint; saved VibeSave same-domain links already work.
- [ ] Confirm the native download card and Photos saving on a physical iPhone; requires the owner's device.

## VibeSave saving on every device
- [x] Removed the iPhone save-help prompt, switch and guide; X videos save as a file on every device (live Android-size and desktop checks saved the full 27 MB MP4).

## VibeSave Safari saving
- [x] In-page video saving with progress, success and failure/retry on iPhone, Android and desktop (no new tab); live phone and desktop checks saved the 27 MB test video. Physical iPhone Safari still untested.
- [x] 42 regression tests pass; live direct link, iPhone-identified main button and blocked-CDN fallback each saved a 27,451,824-byte MP4 without page errors in Chromium (not Safari).
- [ ] Verify actual saving on a physical iPhone Safari; requires a real device outside this environment.

## VibeSave X download reliability
- [x] Update saved app and shared templates to omit referrers, retry blocked X files through a restricted streaming endpoint and offer a direct file link for phones.
- [x] Verify 39 regression tests, live phone-size X download (27,451,824-byte MP4), streamed attachment bytes and the saved UI fallback with a blocked CDN and preview endpoint.
- [x] Confirm the public fallback endpoint is live and streams a complete MP4; physical iPhone Safari saving is tracked above.

## VibeSave Android APK
- [x] Add owner-only upload, replacement and removal with Android APK validation and streamed public downloads.
- [x] Add Admin APK controls and a public download link alongside Chrome installation.
- [x] Verify owner-only upload/removal and identical attachment bytes in seven handler tests; five validation tests and 15 adapter tests pass. Phone/tablet Admin upload/removal and public download checks pass with isolated test responses at 390 and 820px.
- [ ] Owner supplies the actual signed VibeSave APK; device installation cannot be confirmed without it.

## Chat preview factory recovery
- [x] Verify fresh signed-in Chat loads without changing browser ID fallbacks or saved conversations.
- [x] Recognize missing-module factories in both early and route recovery; preserve the existing one-minute reload cooldown.
- [x] Verify simulated factory failures recover in signed-in Chat at 390px and 1280px, including blocked storage and manual Reload; five recovery and five Safari-ID tests pass.

## VibeSave Chrome installation
- [x] Add a visible Install VibeSave button with native-prompt support and browser-menu instructions.
- [x] Add square VibeSave icons and project-scoped manifests on custom and shared hosts; preserve page isolation.
- [x] Verify phone/tablet installation controls at 360, 390 and 820px, simulated native installation events and 13 manifest/routing tests.
- [ ] Confirm installation and home-screen logo on a real phone after Pellux AI publication; the custom-domain manifest handler is not live until published.

## VibeSave cookie consent
- [x] Connect existing cookie settings and first-visit banner to independent saved analytics and advertising choices; basic server visit counting is unchanged.
- [x] Gate managed ads, migrate previous preferences, honor browser privacy signals and verify phone/tablet accept, reject, reload and withdrawal with intercepted provider requests.
- [ ] Persist choices across reload on the live custom domain: its external Worker currently retains opaque-origin protection, which blocks persistent browser storage; keep protection unchanged and display the limitation.

## Custom-domain health checks
- [x] Add owner-only DNS/ownership, HTTPS, published Worker-response and Cloudflare Access checks in project Domains; extend Admin checks to saved domains, www and shared subdomains.
- [x] Verify 33 regression tests and the real signed-in VibeSave results on desktop/phone with no overflow or page errors; incomplete checks remain warnings and never change settings.
- [ ] Confirm live DNS/HTTPS/Worker status after publication: this sandbox cannot resolve external DNS resolver hosts, so actual site health is not confirmed here.

## Selected security fixes
- [x] Require verified DNS ownership before hosting registration, including the save/check sibling paths and hostname-scoped verification writes.
- [x] Reject caller-supplied assistant roles, protect direct database insert/update, and preserve interrupted replies as display-only text; trusted server chat/media saves remain available.
- [x] Restrict Google start and callback to the same approved Pellux origins; 22 regression tests pass and a temporary signed-in account confirms normal messages succeed while forged replies and role conversion fail.

## VibeSave owner-only Admin and visitors
- [x] Restore Pellux AI registration; close only VibeSave registration server-side and remove its sign-up page.
- [x] VibeSave Admin shows visitors, countries, devices and sources only to kinsluv2025@gmail.com; sign-up refused server-side; checked on desktop and phone.

## Clear project domain settings
- [x] Categorize copyable website, project ownership and SSL records, with provider-specific guidance and independent DNS/SSL/hostname/publication states; live DNS unchanged.
- [x] Verify signed-in desktop/phone settings and clipboard actions; 11 domain regression tests pass, preview build OK, no browser errors. YDM shows DNS verified and SSL active separately from pending hostname routing.

## LuxMail signup repair
- [x] Restore the tested flat SDK adapter in saved LuxMail files, repair session readback and wire real verification-code resend without changing verification settings; preserve the previous full source version.
- [x] Verify real live signup reaches the dashboard, password sign-in succeeds and session survives reload on phone/desktop with zero page errors; seven regression tests pass. Existing settings do not require email confirmation, so no verification email was expected; verification-required behavior and resend failure propagation covered by adapter tests. Disposable accounts removed.

## VibeSave published downloads
- [x] Repair production lookup options and identify requests to the provider; allow file downloads without removing published-page isolation.
- [x] Verify a real signed-in X lookup, 27,451,824-byte MP4 download (32.407 seconds) and history readback through the UI against the repaired service; 14 regression tests pass.
- [x] Request publication of the shared repairs to pelluxai.com; live signed-in X download verified (27,451,824-byte MP4), saved history survives reload, and Twitter lookup succeeds; 29 regression tests pass.
- [x] Check other advertised platforms on the live page: YouTube, TikTok, Instagram and Facebook are explicitly rejected by the current X/Twitter-only service; downloads for those platforms are not implemented.

## Domain health email alerts
- [x] Add failure-only email alerts for pelluxai.com and nameydm.com with a suggested fix per failed check, verified-account recipients and per-hour retry deduplication. Ten tests pass; real temporary Admin checks show pelluxai.com healthy and nameydm.com failing HTTPS/routing. Alerts run on explicit health checks, not scheduled monitoring.
- [ ] Verify email delivery to the owner's inbox: their app session was unavailable; no email was sent to the temporary test account. Existing Resend sender is reused; no new sender or DNS changes.

## Namecheap settings in YDM Admin
- [x] Saved Namecheap username, private API key, whitelisted IP, optional proxy and sandbox controls to YDM Admin with guarded read-back. Phone/desktop save/update/test checked with isolated responses; six existing safety tests pass. Real Namecheap connection awaits owner-entered credentials; publication not requested.
- [x] Fix the registrar-settings card never appearing when the older transfer-settings card is already on the page: it now always builds its own fields with a unique id. Live-page reproduction confirmed the API key box was absent before and is visible on phone/desktop after; saved back to the YDM project files and re-verified from the stored copy.

## YDM Admin and Menu visibility
- [x] Show an always-visible Admin & Plans menu entry with access-check recovery; phone Menu and sign-in navigation verified, 15 safeguard tests pass; preserve server-verified permissions and the project owner's access.
- [ ] Verify kinsluvapp@gmail.com Admin sign-in: blocked by unverified YDM email and missing sending domain; never bypass inbox verification.

## YDM repairs and VibeSave account
- [x] Repair YDM script startup, authentication, account restoration, menus and truthful registrar controls; verify real sign-up, password sign-in, session reload and DNS drafts with a temporary account.
- [x] Confirm VibeSave.com is already saved to the matching project owned by kinsluv2025@gmail.com; public DNS still points to NameBright parking.
- [x] Confirm kinsluv2025@gmail.com has Pellux SUPER_ADMIN and verified owner accounts in YDM and VibeSave; customer admin access still requires server confirmation.
- [x] Correct YDM's saved domain from ymd.com to the owner-confirmed ydm.com; owner-session UI confirms the address and all four project DNS records, and verification remains off.
- [ ] Activate ydm.com: requires the owner to replace its existing AWS-hosted DNS records with Pellux project records and complete HTTPS hosting connection.
- [ ] Activate VibeSave.com: requires the owner to replace NameBright parking DNS with Pellux project records.
- [ ] Enable live YDM registration and registrar DNS changes: requires a real receiving registrar service; no simulated success or orders.
- [ ] Publish Pellux AI's shared static-script repair to the live host; saved YDM project files are updated.

## LuxMail builder feature test
- [x] Finish DNS drafts, mailbox filters and compose drafts; verified in the builder with a real temporary project account (save, copy, filters, draft kept after close and reload). E2B Node 22 tests and build pass.
- [ ] Connect Resend and confirm a real test send: blocked because the Resend connection card was declined.
- [x] Builder saved all three additions in LuxMail version 12: DNS setup drafts, combined mailbox search/status filters, and draft-only test email composer/activity.
- [x] Independent E2B Node 22 install and production build passed; saved logic tests passed with Bun (3 tests, 14 assertions).
- [x] Real project sign-in fixed and verified; test command aligned.

## Transfer email notifications and latest publication
- [x] Wire new transfer-request emails to the server-resolved marketplace owner with domain, registrar and account contact details; request-ID deduplication, no duplicate sends, suppression respected, and saved requests survive delivery failure. Real temporary customer submission/reload and owner Admin inbox verified; fixture removed. Actual email delivery awaits sender reconnection.
- [x] Replace all 101 deprecated server-function validators without changing their schemas; replace the deprecated paths plugin with native Vite resolution while retaining hosting plugins. All 298 tests pass; current build OK. Real owner /auth and /build and customer GetDomain flow load without page errors; no new validator warnings after reload.
- [x] Request publication of the latest repairs after basic security checks reported no issues; deployment is scheduled for pelluxai.com, not confirmed complete. Preview customer/owner flows are verified; getdomain.com still lacks required external DNS records.
- [x] Reconnect a verified email sender: Resend key saved, pelluxai.com added, and its DKIM/SPF/MX records published and confirmed in public DNS.
- [ ] Press Verify on pelluxai.com in Resend (still reports not_started); until then sends only reach the account owner's own address, not customers.
- [ ] Finish external GetDomain DNS/HTTPS; retain mandatory hosting ownership proof, since A/CNAME routing cannot safely replace it.

## Pellux DNS branding and current error repairs
- [x] Clarify Pellux DNS targets without removing hosting-issued ownership proof; GetDomain has no customer-visible Lovable branding and its Home source is unchanged. Missing ownership instructions now fail closed.
- [x] Repair confirmed builder provider errors and database validation warnings; live saved-key catalogue returns an available Grok text model without a charged generation. Restore truncated GetDomain auth script through owner-checked save/readback. Pellux home/auth and GetDomain sign-in popup load; GetDomain has no page errors. All 294 regression tests pass; preview build OK. Newly charged AI generation was not exercised.
- [ ] Activate GetDomain sign-in once external DNS records and HTTPS hosting resolve (blocked by missing Telus records and hosting primary redirect).

## Blocking app-database security finding
- [x] Enforce owner-approved visitor fields for isolated app-database inserts/updates, protect identity/privilege fields, and consolidate duplicate dispatch. Existing records, read rules and administrator access unchanged; visitor field approval defaults closed.
- [x] Verify 29 regression tests and real owner save/readback: approved insert/update succeeded, unauthorized fields rejected without changing paid state. Read the shared SDK, owner SQL/migrations, owner-created jobs, cron authorization, app-admin checks and service-only database execution permissions; these remain appropriately privileged. Temporary test table and access rule removed.
- [x] Resolve only the blocking finding after final verification; separate GitHub redirect warning remains unchanged.

## GetDomain DNS, saved transfer requests and offer
- [x] Fix GetDomain's invisible sign-in popup and hidden required signup field blocking sign-in; shared popup recovery, signup verification and signed-in Home account control now use real account state. Temporary marketplace customer signed in successfully through the form.
- [x] Correct incomplete DNS instructions: owner's settings show the exact two A and two hosting-issued TXT records. Shared manual verification and arriving custom-domain HTTPS activation verify DNS with two resolvers and keep sandbox isolation on missing proof or failures; real owner check still returns unverified.
- [ ] Finish getdomain.com routing/ownership/HTTPS and verify sign-in on that origin: authoritative Telus still publishes neither A nor ownership TXT records, and hosting currently redirects connected domains to primary pelluxai.com. User must correct Telus records and unset primary redirect in hosting settings; cannot bypass ownership or change external DNS here.
- [x] Add private signed-in domain/current-registrar requests, customer history, owner Admin inbox and review status; duplicate submissions return the original request. Real customer save/reload and owner review/readback verified on phone and desktop; non-owner Admin access denied. No EPP codes, charges or registrar moves.
- [x] Save server-set 20% offer on transfer and first-year registration; later renewals and existing paid orders unchanged. Concrete discount, request and auth/DNS regression tests pass; test account/request removed after verification.
- [ ] Publish Pellux AI to activate the new transfer request services on the public GetDomain page; current preview flow verified.

## GetDomain transfers and duplicate building code
- [x] Ran the owner's saved-domain verification after the reported Telus A-record update: returned unverified / Waiting for DNS. Public resolvers and authoritative Telus still returned no A records; do not bypass verification.
- [x] Add GetDomain Admin → Plans & Transfer Settings with persisted receiving registrar selection, private Namecheap/GoDaddy/Dynadot/Porkbun credentials, saved-key connection testing and removal; owner save/reload verified. Customers can name any source registrar. Home unchanged.
- [x] Remove seeded transfer progress, simulated completion and fake outbound authorization. Four new rule tests and ten payment/billing tests pass; phone customer request clears the entered code, creates no transfer and shows service unavailable; no browser errors.
- [ ] Enable real inbound/outbound execution after the owner configures a receiving registrar/reseller account and credentials; provider-specific transfer eligibility, fees, execution and polling must be implemented against that account. Connection testing alone does not enable transfers. Publish Pellux AI to deliver new marketplace SDK/settings services.
- [x] Consolidated repeated editor icon imports and removed the duplicate toolbar Settings button; the persistent project-rail Settings control still opens the shared dialog. GetDomain homepage unchanged.

## GetDomain account publication and owned domain
- [x] Keep custom-domain serving from shadowing the app: a project's own `location.origin + "/api/..."` data call, the sign-in script and asset paths now fall through to the app handler instead of receiving the project's index.html; page navigations still serve the project. Verified with a direct check of the serving guard.
- [x] Confirm My Account, DNS Manager and Admin shortcuts are present in the live GetDomain page.
- [x] Save getdomain.com to the owner's GetDomain project through authenticated Settings; reload confirms saved domain and Waiting for DNS. No registrar records changed.
- [x] Give the exact record values and the correct place: the marketplace DNS Manager stores records only in a page-level object (no provider call), so records added there never reach public DNS; nameservers are dns1/dns2.cidc.telus.com, so A @ and A www -> 185.158.133.1 (or ALIAS/ANAME -> pelluxai.com) must be added at Telus.
- [ ] Run the domain check after the user adds the records at Telus, then confirm sign-in works on getdomain.com.
- [ ] Finish getdomain.com DNS connection: domain is saved on the project (custom_domain=getdomain.com, verified=false, published=true) but public DNS has no A/CNAME record and its nameservers are dns1/dns2.cidc.telus.com, so the record must be added at that DNS provider (A @ -> 185.158.133.1, or ALIAS/ANAME/CNAME flattening -> pelluxai.com), then Check domain in Project Settings -> Domains. User declined the platform connect card; record values given in chat instead. Domain purchase location reported by user as GetDomain.com; registrar ownership and certificate readiness are not verified.

## Account navigation and DNS options
- [x] Added phone Admin/Account navigation, homepage account menu, account ID/email/joined details and profile photo setting; owner's Admin navigation and profile save/reload verified without changing roles.
- [x] Added Pellux AI Settings → Domains & DNS records using existing project domain connection/verification; owner's DNS panel opened on phone. GetDomain homepage and DNS records unchanged; account-area question remains available if GetDomain was intended.

## Annual domain billing
- [x] Add opt-in first-year/annual renewal pricing without changing samples or Home; all 1,000 sample listings still have no recurring price.
- [x] Create annual Stripe checkout with once-only first-invoice discount, reservation price snapshots, current signed subscription/invoice event handling, owner cancellation and buyer portal action; registrar renewal remains separate.
- [x] Nineteen tests pass; owner saved $0.99/$19 on an unpublished temporary project and read both prices after reload on phone/desktop, with no overflow or browser errors; test project removed and build OK.
- [ ] Verify Stripe checkout/payment/renewal/cancellation end-to-end: saved webhook present, but Stripe connection test does not report connected; requires working Stripe credentials, test billing and deployment. No real domain listing or payment created.

## Publish GetDomain samples
- [x] Add Marketplace browsing to GetDomain's saved page without replacing Home: search, extension/category filters, 40-row pages, retry and sample-only display without purchase controls.
- [x] Phone and desktop visitor checks verify 1,000 rows, 500 AI rows, $0.99 prices, name search, direct-link reload and return Home; eight existing price/payment tests pass.
- [x] Saved and verified GetDomain's published-page catalog; request Pellux AI deployment to deliver the latest marketplace services.

## Sign-in module recovery
- [x] Keep Reload visible when a route download fails after the shell mounts; unify early and route retry handling and load /auth without an extra lazy page chunk.
- [x] Pre-bundle the four dependencies observed replacing page downloads mid-load. Phone tests verified normal sign-in, failed entry and auth downloads, blocked storage and a stalled download; Reload restores sign-in, with one automatic retry for these cases. Four regression tests and build pass.
- [x] Rule: Pellux AI pages must load or show recovery instead of remaining blank. Read root shell/error boundary, router listeners, protected layout, auth, server fallback, editor preview handler/compiler and published-project handler. Shared public/workspace pages use the repaired guard; previews already report errors with Reload preview; published apps are independently rendered and unchanged. No background job or database function loads browser modules.
- [x] Verified Chat, Build, Settings and History loading as a temporary test account, plus Chat preload-error recovery without console errors. Owner session unavailable this turn; no roles, payments, settings or sample data changed. Publish Pellux AI to deliver these changes to the live site.

## Requested example domains
- [x] Add 1,000 sample .com/.ai listings at $0.99 to GetDomain's marketplace management; preserve existing records and sample purchase protections.
- [x] Verified 500 .com + 500 .ai, all 99 cents and is_demo; signed-in phone management shows all 1,000 and the sample flag. Existing reservation function rejects samples; eight tests and build pass. GetDomain home design unchanged.

## Recurring VibeSave Failed to fetch
- [x] Rule: Cloud accounts and saved data must remain reachable inside the project preview, without borrowing workspace credentials.
- [x] Read startup/retry polling, signup/signin/session/signout, profiles/history/download writes, admin/video calls in the shared adapter; all use the same corrected host. Read editor compiler, version-restored adapter path, published renderer, Cloud connection status/setup, auth and project-function handlers. No background job or database function chooses this browser host; account data, permissions and settings unchanged.
- [x] Preserve saved-source version; fix generated/saved adapters and compiler protection for restored older adapters. Isolated phone preview reproduced failure on preview host, then returned healthy Cloud 200; invalid session still returns 401. Signed-in account/data actions covered by regression tests, not reverified with a real project-account session this turn.

## VibeSave Cloud connection and downloads
- [x] Replace generic startup failures with actionable Cloud errors, safe health retries and serialized polling; fix opaque preview session-request preflights without changing authentication checks.
- [x] Connect real public X video lookup through authenticated project functions; signed-in phone preview successfully retrieved a public SpaceX video. Unsupported/private links remain explicit.
- [x] Verify Cloud sign-in and video lookup; 24 tests pass, including failed-download history and duplicate-download guards. Previous source versions preserved; existing records unchanged.
- [ ] Verify actual file download and subsequent history reload: browser download event did not occur for the external video file. Republish Pellux AI to activate the new video function; production sign-in retains its existing header transport meanwhile.

## VibeSave cloud activation
- [x] Replace local-server accounts and saved history with project-scoped Pellux Cloud accounts and private rows; preserve original and connected source versions.
- [x] Disable the temporary preview override when connected; 22 tests pass. Real signup, signin, reload and fresh-browser history restoration verified; regular accounts have no Admin access. Verification history/profile rows removed.
- Existing temporary accounts are not migrated. Video extraction still requires a video service; no sample result is presented as a real download.

## Cloud connection options
- [x] Add enable-cloud region options and connect-existing public connection form; preserve imported app screens.
- [x] Verify three validation tests and signed-in phone controls: both tabs visible, local addresses rejected, no page errors or overflow; build OK.
- [x] VibeSave uses existing project-scoped Pellux Cloud accounts and private saved-data services without external management keys; independent cloud-account provisioning remains dependent on owner configuration.

## VibeSave connection error
- [x] Remove the sign-up preview status banner and VibeSave header; phone create-account page verified, four preview tests pass, published source unchanged.
- [x] Add project-scoped, editor-only temporary account and sample responses without changing imported source or publishing.
- [x] Verify phone sign-in, sample request, temporary Admin statistics and reload persistence; 19 preview tests pass with no page errors. Real accounts and downloads still require VibeSave's server.

## Chat video repair
- [x] Remove gateway-only startup/poll gates, preserve completed results, and keep polling after temporary status errors.
- [x] Let chat pass an explicitly selected video model while retaining the paid-only credit policy.
- [x] Use the approved saved Grok service for chat videos, including natural-language requests; signed-in phone check confirms the selected service and retained prompt/error after reload, with no page errors.
- [ ] Verify a paid chat video starts and plays inline; blocked by insufficient account credits.
- [x] Inspect Studio, Run, History, connected tools, retries, scheduler, credit and private-playback source; make Chat honor safe pre-charge deferrals.
- [x] Repair Studio/Run/History/connected-tool starts and completion tracking: shared paid starts, no automatic resubmission, bounded existing-cron polling and private video archival.
- [x] Verify phone/desktop controls, History players, Run/Studio credit rejection and expired-file notices; 42 regression tests pass.
- [x] Recheck every video path and credit function; prevent duplicate media starts/realtime poll loops, require confirmation for scripted Run requests, preserve charged refund amounts and consecutive clip playback. Signed-in decline/duplicate checks made zero/one start calls.
- [ ] Verify newly charged video completion, archival and playback end-to-end; blocked by fewer than 60 purchased credits. Republish is required for connected tools and scheduled completion.

## Editor and chat API cleanup
- [x] Keep Project settings only in the bottom dock and Select element only in the preview toolbar.
- [x] Remove legacy chat handler and dotted handler filename; retain the standard chat/completions API and update examples.
- [x] Verify signed-in editor controls and chat API addresses: Settings opens, inspector activates, menu duplicates absent, legacy URLs 404, standard API requires a key (401).

## Luxmail code email delivery
- [x] Confirm configured sender, reject blocked code sends, retain cleanup, and browser-check phone sign-up acknowledgement and sign-in sending-error display; eight regression tests pass.
- [x] Confirm delivery to a real inbox: the owner confirmed the test message from noreply@pelluxai.com arrived (2026-11-28).

## Luxmail HTML safety
- [x] Fix both reported HTML insertion warnings; browser-verified inert malicious HTML, safe sender options, working compose controls and mobile/desktop mail screens; saved Luxmail version 23.

## Admin project agent
- [x] Add persisted project-agent on/off, project coding-provider switches, private key status and recent successful build activity; expose the existing E2B credential slot.
- [x] Verify settings rules (three tests), parser/syntax regression tests and signed-out Admin protection; compilation succeeds.
- [ ] Verify authenticated Admin save/readback and a project build with the controls — requesting user's app session unavailable.

## Pellux Domains
- [x] Create separate account project with marketplace, search/filter, details, cart, buyer accounts/history, offers and owner listing management; verified mobile/desktop catalog and owner add/delete.
- [x] Wire existing Stripe checkout and signed atomic fulfillment; buyer signup/signin/order history/reload verified, payment safeguard tests pass.
- [ ] Live purchases need a valid Stripe secret in Admin → Providers and real owned listings; sample listings cannot be purchased. Publish Pellux AI to activate new marketplace services on pelluxai.com. Registrar transfers remain manual.

## Myndely preview pages
- [x] Add isolated temporary data for live rooms, profile editing, messages, people and settings; keep real services unchanged.
- [x] Verify mobile and desktop navigation, profile save, message send and reload persistence; real broadcasts, calls, payments, verification and admin actions still need Myndely's server.

## New workspace
- [x] Connect GitHub API fresh in this workspace and import kinsluv2025-ops/giftedone via its source ZIP; saved as giftedone.
- [ ] giftedone preview needs its project backend URL/key — browser reports missing backend URL; GitHub import button still uses the previous per-user connection.
- [ ] Connect Google Search Console fresh in this workspace — connection was declined; awaits user authorization.

## Imported project preview
- [x] Switch ghdtrading frontend to authenticated native Pellux bot routes; preserve original Edge files and isolated demo preview. Verified signed-in settings save/readback, start/stop, balance missing-key response and safe tick skip; publish required for updated SDK.
- [x] Fix and browser-verify ghdtrading startup when storage and browser locks are blocked.
- [x] Open ghdtrading main pages in isolated demo preview and retain temporary data across reloads (dashboard, Admin, saved setting verified).

## Monitoring review
- [x] Restore compatibility redirects for old /projects list and detail links; signed-in TipWise/list access and signed-out sign-in verified, with two regression tests.
- [x] Verify explicit build cancellation: real signed-in Stop restored the credit hold, kept original files and created no version after reload; durable cancellation and atomic saving preserve background navigation.
- [x] Verify and fix editor auto-save losing in-flight typing.
- [ ] Payment safeguards implemented; checkout remains blocked until the owner provides a valid Stripe secret credential.

## Done
- Chat reply delivery and clean Stop with retained partial replies
- Pellux AI logo applied to public pages, account entry, workspace navigation, social sharing, and browser icon
- Image Studio media editing: upload/drag-and-drop images or videos, streamed previews, edit presets, error recovery, and gallery saving
- Security findings + dependency updates + homepage SEO/metadata, sitemap, robots
- Landing page, /auth (email + password)
- Provider-independent AI contracts + server adapters (text, image; video pending key)
- Server functions: conversations, messages, generations, projects, files, versions, profile, usage
- Streaming /api/chat endpoint with auth, validation, rate limiting, usage tracking
- Authenticated shell + routes: /chat, /images, /videos, /code, /projects, /projects/$id, /history, /settings, /admin

- Video provider adapter (async create/poll, configurable REST base URL)
- Chat file/image attachments included in /api/chat
- Admin providers UI (enable + default model, no secrets) with audit logging
- Audit logs for provider/model changes, suspensions, sandbox stop/destroy
- Shared /api guard: auth + body cap + zod validation + per-op rate limits

- Video job auto-retry/timeout recovery with clear failure states
- Chat attachment inline previews + content-type labels
- Audit log filters, search, CSV/JSON export

- Realtime (push) video job updates + categorized failure reasons and next steps
- OCR for image chat attachments (text added to context and shown under preview)
- Saved audit-log presets + shareable filter links

## Next
- Assign SUPER_ADMIN role to the owner account after signup
- Set VIDEO_AI_API_KEY to activate Video Studio
- Phase 2: isolated sandbox execution + preview gateway (separate service)

- SUPER_ADMIN granted to owner account; admin nav appears for role holders
- Admin > Users: invite staff by email (no passwords) + grant/revoke roles, audit-logged

## Phase 2 — external sandbox execution (this turn)
- [x] `sandboxes` table + RLS (own read, admin read, suspended blocked)
- [x] Provider-independent `SandboxProvider` with E2B and Daytona adapters (`SANDBOX_PROVIDER` swap)
- [x] Approved runtime profiles only (static / node / vite) — no client-supplied shell commands
- [x] Authenticated `startProjectSandbox` / `getProjectSandbox` / `stopProjectSandbox` with rate limits and file-size caps
- [x] Project workspace "Run sandbox" panel with live status, logs and iframe preview
- [x] `/admin` Usage tab: per-provider spend estimate, tokens, job health, live provider/model swap
- [ ] Blocked: real end-to-end run needs `E2B_API_KEY` (or Daytona) and `VIDEO_AI_API_KEY` — credentials were declined

- GitHub 1-click connect (OAuth keys in Admin) — done; waiting on admin GitHub OAuth app keys

## Lovable-style builder
- [x] Live build text while the AI writes
- [ ] Smart suggestions that change after each build
- [ ] Tap an element in the preview to edit it
- [ ] Preview error banner with "Fix with AI"
- [x] On-demand Cloud backend (Enable backend button per project)
- [x] Supabase management keys in Admin → API keys

## Uploaded chat design
- [x] Match the neutral dark chat layout, mobile history, composer and reply actions without changing account access.
- [x] Verified a real signed-in reply, saved history, close button and nonempty text download; phone/desktop have no horizontal overflow or browser errors.

## Selected video privacy finding
- [x] Require a completed saved generation after signature verification; stream without cached redirects or reusable provider links. Four security regression tests pass and unsigned HTTP requests return 404.

## All-provider video privacy
- [x] Replace provider links in studio, status replies and connected-tool listings with revocable saved-video links; keep upstream addresses service-only, including live updates.
- [x] Twelve media tests pass; signed-in disposable video played at 854×480, seeking returned 206, the same link returned 404 after deletion, and the video disappeared after reload. Republish needed; previously exposed provider links and downloaded copies cannot be revoked.

## Combined chat media
- [x] Remove standalone Image and Video workspace navigation buttons; keep Audio accessible and preserve saved media and studio pages.
- [x] Add Chat/Image/Video composer choices and + menu.
- [x] Save media references, resolve video progress on reopen, and preserve visible creation failures in saved messages.
- [x] Verify real chat reply, image creation/reopen/download/expand, animation setup, phone/desktop layout, and video credit rejection; 14 tests pass and build is clean.
- [ ] Verify real video generation/playback/reopen: blocked by insufficient purchased video credits on the test account.

## LuxMail phone layouts published
- [x] Republished LuxMail from the builder as the owner; live published_at refreshed and the served page at pelluxai.com/p/luxmail contains the phone-layout styles (bottom-sheet dialog, safe-area padding, full-width search, wrapping DNS values). Page loads at 390x844 with no page errors.
- [ ] Open the DNS, mailbox search and compose windows on the live site: blocked because sign-in there does not hold the session — the server returns a valid token, but the published page runs in an opaque-origin sandbox where the session is lost on reload, so the dashboard cannot be reached. Temporary sign-up accounts created for the check were deleted.
- [x] Chat page: Reload button instead of blank screen after updates
- [x] Chat page: Menu button in top bar

## Reload message false alarm on LuxMail
- [x] Show the "Pellux AI was just updated. Reload to continue." bar only on real evidence: an actual module/chunk load failure, or a screen that stays empty across three checks. A page that merely stops reporting "ready" no longer triggers it.
- [x] Verified with a signed-in LuxMail builder page (no bar over 20s with "ready" forced false) and a broken /chat load (bar still appears); build OK.

## LuxMail Resend email delivery
- [x] Add a safe setup check that reports key validity and each sender domain's state without sending mail; the button appears only once a key is saved.
- [x] Save the owner's Resend key as the project secret and let LuxMail's Admin Panel pick it up automatically, so no key is pasted twice; the key is never returned to the browser.
- [x] Add pelluxai.com to Resend and publish its DKIM, SPF and MX records at name.com; public DNS confirms all three values, and the owner's test from noreply@pelluxai.com arrived.
- [ ] Verify pelluxai.com in Resend so customer addresses receive mail; the domain still shows not_started, which limits delivery to the account owner.

## LuxMail dashboard controls
- [x] Compose: full-address sender and project-user recipient selectors saved to LuxMail; 16 tests pass, phone/desktop controls and exact send payload checked with an isolated adapter. Live delivery not retested; existing sender restrictions and draft policy preserved. Publish LuxMail to update its live page.
- [x] Refresh per-custom-domain MX/SPF/DKIM badges from real DNS on Verify Domain; unknown DKIM stays unconfigured without provider selector. Real public DNS and isolated phone/desktop button flow checked; owner-authenticated dashboard check unavailable. Publish needed for live service changes.
- [x] Connect Domains and DKIM/SPF to read-only live DNS checks; actual Pellux MX/SPF/DKIM values confirmed, provider status kept separate.
- [x] Persistent alias creation/reload/deletion tested with an isolated admin; inbound alias mail read back through filtered Logs. Logs distinguish received from provider acceptance.
- [x] Consolidated menu and removed repeated actions/mock verification. Phone/desktop checked without overflow or page errors; 18 tests passed, container check returned no errors. Test data removed; Pellux AI publication needed for new server actions.

## LuxMail replies, billing and accounts
- [x] Add received-message reply/forward and saved signatures in dashboard and webmail.
- [x] Add Admin-editable $1 USD/month starting price, monthly checkout, billing portal and signed webhook synchronization; prices and account links are server-validated, unpaid/mismatched events rejected.
- [x] Add saved profiles, privacy controls and content-free browser notifications while mail is open.
- [x] Add current-password changes, Admin mailbox reset, mailbox recovery-email verification and single-use reset codes, plus existing app-account recovery controls; password updates revoke mailbox sessions.
- [x] Save four LuxMail source files with ownership/unchanged-draft/readback checks; real mailbox sign-in, persisted preferences, reply/forward and password/session revocation checked on phone/desktop. Admin billing, inbox privacy/signatures and notifications checked through an isolated adapter; 38 regression tests pass and generated-app container check returned no errors. Disposable mailbox removed.
- [ ] Activate monthly charges: requires valid existing Stripe credentials and webhook signing setup; no real charge or webhook delivery performed.
- [ ] Confirm recovery-email inbox delivery: requires access to a separate real recovery inbox and verified sender; suppression/replay/expiry safeguards tested without sending customer mail.
- [ ] Publish Pellux AI and LuxMail to activate the new shared account actions and saved screens on the live site.

## LuxMail live signing, billing and delivery
- [x] Gate mailbox and Admin sending on fresh provider-managed SPF/DKIM readiness; custom sender domains added through the provider, with CNAME records included in DNS results.
- [x] Store real provider IDs, refresh pending status from the provider and consume signed delivery events; Logs shows sender, recipient, timestamp and received/accepted/delivered/delayed/bounced/failed/complained/suppressed statuses.
- [x] Saved the supplied Stripe button and $0.99 monthly price in Admin; dedicated Billing screen renders real Stripe $0.99/month subscription UI and a LuxMail-prefixed account reference. Phone/desktop checked; 44 regression tests pass. Stripe product currently named Ydm, unchanged.
- [ ] Confirm automatic paid-account fulfillment for the supplied button: existing custom checkout handler requires Stripe private credentials and a verified payment-link mapping; button alone does not activate an account, and no real payment was submitted.
- [x] Saved and republished LuxMail at its existing slug; requested Pellux AI publication for the shared email changes.
- [ ] Send and verify a mailbox test: blocked by missing CNAME rsend.pelluxai.com → send.forge.rmta.net and awaiting the recipient address; inbox placement requires recipient confirmation or authorized inbox access.
- [x] Rename ydm.com to nameydm.com in YDM
- [ ] Connect Cloudflare API in new workspace: blocked because the connection request was declined.

## Custom tags and HilltopAds files
- [x] Add Admin live public checks for saved verification meta tags and root text files, with explicit unavailable and mismatch results.
- [x] Add project settings and menu controls for verification meta tags, ad code, and root text files.
- [x] Add Admin → HilltopAds with project selection for owner-managed tags and uploads.
- [x] Include ad-snippet upload so the owner can supply HilltopAds code themselves.
- [x] Verify tags, ad code and ads.txt save/reload as a temporary signed-in project owner on phone/tablet, with no page errors or horizontal overflow.
- [x] Provide ad-code controls for the owner to enter the HilltopAds snippet themselves; do not invent or activate ad code.

## Project shared-link previews
- [x] Add description generation in General and Banner controls.
- [x] Apply saved descriptions and public banner images to shared-link metadata.
- [x] Verify real AI description drafts, General/Banner save/readback on desktop/phone, public metadata and PNG delivery with a temporary test user; five metadata/image regression tests pass. WhatsApp itself was not checked.

## VibeSave ad card live status
- [x] Every Admin → Ads network card shows a Live status, the pages it runs on, Check if live and Open live site; unsaved edits show Not live yet. 14 tests pass; phone/desktop checked with an isolated adapter and stubbed providers.
- [ ] Owner check in the signed-in VibeSave Admin with the real saved networks: needs the owner's Admin session.

## VibeSave ad card check repair
- [x] Reproduce missing HTTPS base for relative images and protocol-relative ad scripts; preserve opaque-frame isolation.
- [x] 43 ad regression tests pass; browser checks exercise all six cards, retries, saved/unsaved changes and independent blocked-script failures at 390px and 1280px with stubbed provider responses. Actual owner Admin and paid delivery remain unverified.
- [x] Synced the repair to the saved VibeSave Admin page after access recovered; published commit 773bd84 confirmed. Live page returns 200 and serves the repair. Actual exported live monitor checked all six real saved units: AdSense, referral banner and both Adsterra units pass; both HilltopAds script URLs return 404 and correctly fail. No provider responses were mocked.
- [ ] Replace the two expired HilltopAds script URLs: requires fresh complete snippets from the owner’s HilltopAds dashboard.
- [ ] Verify cards inside the owner’s signed-in Admin screen: the owner’s separate VibeSave session is unavailable; live exported card logic and actual provider responses were verified instead.

## VibeSave Admin ad saving
- [x] Reproduced with the real saved cards: a provider refusing the automated check (Adsterra HTTP 403) on an untouched card blocked every save. Now only changed cards can block, and provider refusals warn. Real saved cards pass; a changed card with a non-existent address is still rejected. 91 ad tests pass, including warnings clearing after edit/removal.
- [ ] Takes effect on vibesave.xyz after Pellux AI is published; owner's signed-in Admin save not exercised.
- [x] Admin edit-and-save test: drives the real Ads panel (edit, empty, remove a card, edit a verification tag), taps Validate & save networks and checks the saved copy and that duplicate warnings clear; ad providers and DNS simulated.

## VibeSave AdSense approval checklist
- [x] Admin checklist for policy pages, original content, navigation and AdSense code/ads.txt, with what to do for each open item; read-only. 27 tests pass; phone and desktop checked with VibeSave's real saved site and live files.
- [ ] Works on vibesave.xyz after Pellux AI is published; owner's signed-in Admin not exercised.
- [x] The five open items for vibesave.xyz: Google advertising wording added to the saved Privacy Policy; About and Contact Us open at /about and /contact; "How it works" and common questions on the home page; Adsterra Popunder paused at the owner's request (card kept, pages unticked); saved sitemap and robots.txt list vibesave.xyz. Live phone check passed for the pages and guide; the pop-under no longer loads.
- [ ] vibesave.xyz/sitemap.xml still answers with the Pellux AI sitemap until Pellux AI is published (the fix is in the custom-domain handler).
- [ ] Switch the Adsterra Popunder back on after Google's review: owner's call, in Admin → Ads.

## Myndely Live migration
- [x] Imported all 303 source files plus two browser entry files into existing Myndely Live; transferred ten media files, preserving the original project.
- [x] All 305 prepared files match stored rows exactly; editor landing page and real logo verified. Public /p/myndely returns 200 and renders on a 390px browser.
- [ ] Full server-feature migration (live broadcasts, payments, AI and private account data): needs original service settings/secrets and source-project data exports; browser compilation cannot deploy TanStack server functions.
- [ ] Connect myndely.live: public DNS still has A 185.158.133.1 and no _pelluxai ownership TXT; requires owner DNS changes. Current domain remains unverified.
- [ ] Publish Pellux AI media compiler improvements so transferred video pointers/HTTPS assets work in public compilation; latest imported page is already public at /p/myndely.

## Ghdtrade one migration
- [x] Created project Ghdtrade one under the owner's account and imported 133 of 134 files (binary bun.lockb left out; package-lock.json kept); stored rows match the source exactly; icon transferred.
- [x] Published at pelluxai.com/p/giftedone; sign-in screen renders in the editor and on the public page (390px).
- [ ] Signed-in dashboard, Admin and bot controls on the Pellux copy: needs the owner's sign-in; not exercised.
- [ ] Bot functions, accounts and trade data still run on the original service; moving them needs the owner's exchange keys and a data export, and must not run two bots at once.
- [x] 17 Dec: owner chose the Pellux runner. Saved frontend now uses the Pellux connection (original client and sign-in page kept under backup/), Admin has a Trading card (Start/Stop, order size, spread, LBank check), only the owner's email can create an account, editor preview uses the demo.
- [ ] Waiting on the owner: publish Pellux, switch off the original bot, create the account at pelluxai.com/p/giftedone, save a new LBank key without an address limit, press Check LBank connection, then Start. Signed-in pages and a real accepted order are not verified.
- [ ] Follow Coin, auto price range and signal settings are saved but not acted on by the Pellux runner; it places one buy and one sell a minute and does not cancel older orders.
- [ ] An older bot (deleted project e01370de) is still switched on and refused by LBank every minute since 3 Dec; owner has not said whether to turn it off.

## Giftedhands migration
- [x] Imported all 471 original files and four branding assets into owner-verified Giftedhands (d50523a3-f079-42ef-af9f-1121fd43bf90), plus two hosting entry files; all 473 saved files match readback. Original app and contracts unchanged.
- [x] Security check on the Pellux copy: 10 flagged lines cleared (chart styles and theme start-up no longer use raw HTML; server-side reads of the admin key name are no longer counted). Shield count not viewed in the signed-in editor.
- [x] Editor preview fixed: server-only parts are left out of the preview as a real build would; home, Swap, Staking, Games, Terms and Sign in pages render in the editor.
- [ ] Launch still blocked: wallet services, games and other server features need the project's own server, which Pellux static hosting does not run; left unpublished.
- [ ] Private accounts/records, wallet swaps, staking, games and Admin remain unverified; require source-project record exports and working server services. No private source records read, no funds moved and no contracts deployed.

## Builder spec check (items 1–6 from the owner's list)
- [x] 1. Project fields (backend address/key, sandbox id, preview address, published address) added and kept filled in by the database.
- [x] 2. Standard Vite starter: "Create empty project" now saves the 12 starter files; a new project's preview opened with the starter page (4 tests pass). AI-generated projects are asked for the same package list and server settings.
- [x] 3. Live preview with E2B: already present (sandbox runner with E2B, Daytona and Fly.io on the Run page; the build page previews instantly in the browser). The e2b package is not installed because the hosting runtime calls E2B directly.
- [x] 4. Chat modes + agent loop: already present (Chat, Plan, Build on the build page).
- [x] 5. Owner-connected backend: already present (Backend hub → connect with address and public key, validated server-side).
- [x] 6. One-click Publish: already present (Publish control); the published address is now saved on the project.
- [ ] Not built: pushing each build's changed files into a running sandbox (updatePreview) and publishing from a sandbox build — the browser preview and current publish cover these today; owner's call.

## KinsVerse migration
- [x] Imported 647 of 648 KinsVerse files into the owner's existing project Kinsvesre (f8ef750a-31fc-4bf9-951c-65a558954dac); binary bun.lockb left out, original index.html kept as backup/index.original.html; 51 images transferred. All 648 saved rows match readback; original app unchanged.
- [x] Compiled the saved files and opened them in Chromium at 390px: home, sign-in and the feed's sign-in redirect render with the real logo and no page errors.
- [x] Checked all 31 protected addresses while signed out at 390px: each returns to the KinsVerse sign-in form without page errors; the opening splash clears and email/password controls are visible and usable.
- [ ] Waiting for the owner to sign into the Kinsvesre preview with their KinsVerse account, then verify Feed, Profile, Wallet, Settings, Notifications, Market and Admin (where permitted). The owner's Pellux editor session could not be restored in the sandbox.
- [ ] Not published and kinsverse.org still points at the original app; publishing and moving the address are the owner's call. Install-app manifest and offline support from the original build are not reproduced.
- [x] Ghdtrade one runner: saved API key preview (first/last four characters) in Admin; the bot's own unfilled orders are status-checked and cancelled after an owner-set time (default 5 minutes) and after Stop; Follow Coin, auto price range and signal settings now decide sides and price limits; Admin Trading Activity shows connection checks, starts/stops and accepted/rejected/cancelled orders. Rule tests pass; Admin page checked with sample data on desktop and phone.
- [ ] Not verified against LBank: listing open orders and cancelling need a working key (none saved on the Pellux copy yet). First real run after the owner saves a key should confirm "Cancelled unfilled" rises in Trading Activity. Needs Pellux AI published first.
- [ ] Waiting on the owner: no LBank key or account exists on the Pellux copy of Ghdtrade one yet (checked 17 Dec), so order listing and cancelling could not be verified. After publishing and saving a key, press "Check order listing and cancelling" in Admin → Trading; it places no order and cancels nothing. The exact LBank reply to a cancel for a missing order is unconfirmed.
- [x] Giftedone (18 Dec): owner chose a direct LBank connection; proxy switched off for the owner account (address kept). Bot now reaches LBank, which rejects the key with 10022.
- [ ] Waiting on the owner: on LBank, enable Spot Trading on the API key and remove its IP limit (or create a new key without one and save it in Giftedone Admin). Then orders should be accepted on the next minute.
- [x] Giftedone (18 Dec): owner chose to keep the Pellux-run bot. Admin's Webshare Proxy card now accepts the details as separate host / port / username / password fields as well as a full address; 10 proxy tests pass, the card file parses, build OK, and the saved project file was updated.
- [ ] Waiting on the owner: paste the working Webshare details (or save an LBank key with no IP limit) in Giftedone Admin, then press Check LBank through proxy. The card itself could not be opened in a browser here because the project needs its own sign-in.
- [x] Giftedone (19 Dec): Pellux bot switched off again (it had been turned back on at 13:35 UTC) and locked while the page uses the original service: the minute runner skips and stops it, Start is refused, and Admin shows "Pellux bot: Stopped and locked". Admin has a Webshare Proxy card again that checks the original service's proxy. Rule tests pass; saved project files updated.
- [ ] Waiting on the owner: publish Pellux AI so the lock and the confirmation line go live, then sign in at pelluxai.com/p/giftedone → Admin and confirm both lines and the proxy check. The signed-in Admin page could not be opened here (needs the owner's original Giftedone sign-in).

## Supabase account sign-in
- [x] Sign in to Supabase appears with the Admin keys and opens Supabase; Supabase recognises the saved Client ID.
- [ ] Supabase answers "redirect_uri not allowed" for https://pelluxai.com/api/public/supabase/callback: the owner must add that exact address to the OAuth app's redirect list in Supabase, then sign in on pelluxai.com. Sign-in completion and project picking unverified until then.

## Duplicate project (25 Dec)
- [x] Duplicate button on every project card and in Project Settings → General. Copies files, description, icon and banner into a new unpublished project; link name, domains, listing, keys, app accounts and app data are not copied, and the original project's ID inside copied files is switched to the copy's. Owner-only (admins cannot copy other people's projects), all-or-nothing. Checked as the owner on phone and desktop sizes; test copies removed.
- [x] After review: a copy of a project with its own Pellux Cloud backend no longer keeps that backend's address or key in its files (checked with a temporary project, then undone). Apps set up to talk to an outside service (Giftedone, KinsVerse, Giftedhands, Isokan) still talk to it from a copy — stated in the dialog.

## Duplicate integration choice
- [x] Keep/Disconnect choices appear in both Duplicate entry points; shared-account and custom-code warnings explain the scope. Cloud isolation remains unchanged.
- [x] Owner-only atomic copy respects the choice; twelve actual database transformation checks and four signed-in UI copies verify removal/preservation, dependencies, publication defaults and unchanged originals. Unsigned duplication is rejected.
- [x] Both choices and Settings verified at 390×626 and 1280×1800; all test projects removed. Safety-review dependency finding fixed and retested; build and eight copy unit tests pass.

## Duplicate like Lovable (25 Dec)
- [x] Owner chose a single Lovable-style copy: Keep/Disconnect choice and automatic file rewriting removed; dialog warns to review service addresses and keys kept in files. Cloud backend, secrets, connections, link, domain, accounts and data stay with the original.
- [x] Checked as the owner at 390x626 and 1280x1800 with a temporary project (removed afterwards): one-step copy, review note shown, files identical apart from the project ID, copy unpublished, original unchanged. 9 copy tests pass; review clean.

## Copies cannot control the original bot (25 Dec)
- [x] A duplicated Giftedone keeps Start and Stop switched off, with an explanation, until it is connected to its own service; the original's controls are unchanged. Saved to Ghdtrade one and the existing copy Ghdtrade 2 (restore points made first). Checked with a pretend bot on phone and desktop sizes; no live bot touched.
- [ ] Needs Pellux AI published for a copy to unlock after it gets its own service; until then copies stay locked. Settings pages in a copy (limits, keys, proxy) still save to the original account while it shares that service.

## Giftedone "Why No Orders?" check (25 Dec)
- [x] Giftedone Admin has a read-only Why No Orders? card under the Original Giftedone Bot card: it reads the original bot's last recorded runs and names the cause (bot not being run, low balance, LBank refusing the key or order, no free order slot, size limits, proxy failure). It calls no bot function. Restore point 18 made first. 9 rule tests pass; checked with pretend records on phone and desktop sizes.
- [ ] Waiting on the owner: sign in at pelluxai.com/p/giftedone → Admin and read the card's result; the real records are on the original service and could not be read from here. The messages are matched against the copy of the original bot's code saved on 16 Dec; a newer original bot may record wording the card shows as "not recognised".

## Ghdtrade one back on Pellux AI (25 Dec)
- [x] Saved a complete restore point and repaired Admin's View Dashboard navigation so it stays inside Giftedone rather than opening the Pellux home page. No bot/settings/credential changes.
- [x] Deployed Admin navigation passes at 390px and 1280px with isolated no-trading dependencies: stays inside Giftedone, zero writes, zero runtime errors. Live sign-in also opens. Actual signed-in controls and live LBank check still require the owner's Giftedone session.
- [x] Owner asked to run pelluxai.com/p/giftedone on Pellux AI and remove the Lovable service. Restore point 20 (151 files) saved first; connection, sign-in, Admin and home page switched to the Pellux versions; Lovable service address file, second connection script, original-service cards and old backups removed (140 files). Bot not started; saved key, proxy and settings untouched; Ghdtrade 2 untouched.
- [x] Read-only checks: the saved LBank key through the saved proxy is accepted by LBank (leaves from the allowed address, free USDT and GHD seen), both with a plain request and with Pellux's own connection code run here; live page shows the Pellux sign-in at phone size and contacts only pelluxai.com; Pellux no longer treats the project as connected to an outside service.
- [ ] Waiting on the owner: sign in at pelluxai.com/p/giftedone with the Pellux account, press Check LBank connection in Admin (the proxy path on the live hosting failed on 19 Dec and is unverified there), review order size/spread, then press Start. Signed-in pages were not opened here.
- [ ] Ghdtrade 2 still points at the Lovable service and, being the only project on it now, its Start/Stop for the Lovable bot unlock. Keep the Lovable bot off while the Pellux bot runs.


## Giftedone varied order ranges
- [x] Add optional Admin minimum/maximum spread and GHD size controls, independently sampled per side and atomically validated; existing live settings and Ghdtrade 2 unchanged.
- [x] 46 trading-rule tests pass; actual published card/theme passes at 390px and 1280px with isolated reads/saves, confirmation, invalid bounds, rejected-save retry and reload. Unsigned local save returns 401. Restore point 22 saved before syncing Admin; no real exchange actions.
- [ ] Publish Pellux AI to activate the new settings action and runner sampling; owner then enables ranges, enters their own bounds and saves in Giftedone Admin. Actual signed-in live saving awaits publication and the owner’s Giftedone session.

## Giftedone confirmed fill volume (26 Dec)
- [x] Store server-confirmed bot order identities and real LBank fills; aggregate actual buy/sell/total volume, never accepted or cancelled orders. Existing active and stopped cleanup paths retain identities; no trading actions added.
- [x] Correct the Filled Volume card's loading/error/empty states and reject legacy accepted-order totals; restore point 23 saved, tested template matches saved card by hash. Owner-set percentages and live settings unchanged; Ghdtrade 2 untouched.
- [x] 56 fill/trading tests pass, rolled-back real-database aggregation and access checks pass with no test leftovers, phone/desktop card checks pass, build OK and code review clean. Read-only LBank history returned 2,345 account fills; reconciliation found no attributable tracked-bot fills, placed/cancelled no orders and verified live settings unchanged. Previously closed untracked orders cannot be reconstructed.
- [ ] Publish Pellux AI to activate confirmed-fill reporting, then the owner signs in and refreshes Filled Volume in Giftedone Admin. The live published server and owner's signed-in session remain unverified; the updated card refuses old totals until publication.

## Giftedone bookings and active trades (26 Dec)
- [x] Remove the 1% auto-band floor and stop the moving auto-range flattening owner-selected spread ranges; manual safe bounds stay enforced.
- [x] Add optional active IOC buy/sell with owner-entered per-trade/daily USDT caps, wait time, price distance, account-wide open-order checks and fail-closed spend reservation; off by default, no live settings changed.
- [x] Added the Admin card to Ghdtrade one with restore point 24; saved card and template hashes match; Ghdtrade 2 untouched.
- [x] 80 related trading tests pass, rollback-only real database reservation/cooldown/daily-reset/access checks pass with no leftovers, and phone/desktop Admin controls pass with isolated no-trading reads/saves; build OK and independent review clean.
- [ ] Publish Pellux AI and owner enables active trades after choosing limits; no live orders will be placed by this task.

## Giftedone active trade limits and status (27 Dec)
- [x] Remove the daily 100,000 cap end-to-end; use seconds while preserving old minute settings and live configuration.
- [x] Show off/stopped/waiting/failed status honestly; persist missing failed and skipped checks without sending trades.
- [x] Saved restore point 25 and synced the Giftedone card (hash verified); 85 trading tests and rollback-only reservation/access tests pass, with no real settings or orders changed. Phone/desktop card checks and build pass; independent review clean.
- [ ] Publication and owner-signed-in real active trading remain owner actions; do not enable, start, stop, place or cancel.

## Giftedone active trades try the other side (27 Dec)
- [x] When the chosen side is blocked by the account's own order, distance, size, safe range or an empty book, check the opposite side once in the same run; still one order at most, own-order and limit rules unchanged. Read failures and a used-up daily limit never switch sides.
- [x] Status reports both sides' reasons; restore point 26 saved and the Giftedone card synced (hash matches template). 72 trading tests, phone/desktop card checks and build pass. No live settings, orders or bot state changed; Ghdtrade 2 untouched.
- [ ] Publish Pellux AI so the running bot uses the new rule.

## Connect Supabase link
- [x] Add /api/supabase/connect, /callback and /select, the /build/supabase picker and a Connect Supabase button on /build; keep the Integrations connection working. 21 tests with a stand-in for Supabase and signed-out checks of the three addresses pass.
- [x] Owner's choice: the connection starts from one Pellux project and the picked Supabase project is saved to that project.
- [x] Signed-in browser run (temporary test account, removed after): Projects button, real Supabase accepts the pelluxai.com/api/supabase/callback return address for the saved OAuth app, declined and mismatched returns, refused code and expired connection on the picker. Fixed the picker staying on "Finishing…" after a refused connection.
- [ ] Owner publishes and approves one real connection on Supabase; listing real projects and saving a pick need the owner's Supabase account and were not exercised.

## Safe Supabase management
- [x] Add visible account disconnect and project picker controls in Projects and Integrations, plus confirmed disconnect and selection on the picker. Existing different backends remain protected; no migration or destructive disconnect.
- [x] 39 tests and isolated signed-in 390px/1280px checks pass: cancel, failed/successful disconnect, picker navigation, protected backend, explicit saving and no overflow. Build OK; independent review clean. All connection writes intercepted; no live account or project changed.

## Primary-domain redirect loop
- [x] Remove only the app-level pelluxai.app → pelluxai.com redirect and its obsolete helper. Preserve custom-project forwarding; no DNS, Cloudflare, primary-domain setting or new redirect changes.
- [x] 29 focused tests pass, including primary-host root/build requests reaching the page handler; preview home and signed-in Projects return 200 in Chromium with a temporary test account. Build OK; independent review clean.
- [ ] Publish the app-code fix, then verify production pelluxai.app and /build stay on .app. Production still serves the old reverse redirect; hosting's .com → .app redirect remains unchanged.

## Project links on pelluxai.app (27 Dec)
- [x] Saved and shown project links use pelluxai.app/p/<link name>; link names, publish state and verified custom domains unchanged; no project created or renamed.
- [x] The app answers forwarded project addresses that arrive on pelluxai.app as well as pelluxai.com.
- [ ] <link name>.pelluxai.app (e.g. giftedone.pelluxai.app) does not reach hosting yet: its DNS answer is a placeholder that is not routed through Cloudflare. Waits on the owner's Cloudflare wildcard record being proxied; then switch the subdomain display on.

## Apps calling the retired pelluxai.com address
- [x] VibeSave: saved connection file and the shared template now call pelluxai.app; the shared sign-in script does too (needs Publish).
- [x] Other apps' saved files updated (Ghdtrade 2, Isokan African, LuxMail, Myndely Live, Ydm Registrar): only the old address in direct calls changed, after a restore point for each; templates match.
- [ ] Publish Pellux AI so the shared sign-in script sends every app to pelluxai.app; until then app sign-in on the other apps still fails.
