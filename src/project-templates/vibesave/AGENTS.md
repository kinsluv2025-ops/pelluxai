- Keep saved VibeSave templates outside the workspace TypeScript graph and copy them to the project's own files; imports belong to that hosted app.
- VibeSave installation uses InstallApp and manifest-only metadata; projectInstallManifest scopes launch URLs to the project path or dedicated host, preserving page isolation without service workers.
- Optional scripts run only through per-purpose consent, with isolated revocable ad execution; managed ad saves preserve inert templates so future edits cannot bypass preferences.
- Cookie settings use the shared consent module and Google Consent Mode signals; basic server page-view counting remains separate from optional interaction tracking.

- APK management uses the owner-authenticated project-apk HTTP route and Storage API; public downloads expose only the active APK, never project secrets, and remain separate from Chrome installation.
- On iPhone/iPad (any WebKit browser, incl. in-app and desktop-mode iPad) never click an in-memory blob link: X saves use the server attachment link, other sites the share sheet, because WebKit opens blob videos in a black unplayable player.
- X attachment links use a relative public endpoint and binary attachment delivery, keeping the visitor's domain visible and avoiding inline media playback; in-memory share files retain video/mp4 for Photos.
- Install card text and optional https APK link live in saved src/lib/installCard.ts, edited only via owner-verified install-get/install-save actions (plain text, compare-and-swap), so Admin edits never change code.

- Ad frequency uses anonymous per-network browser timestamps only, failing closed when storage is blocked; saved Admin frequency is normalized server-side so reloads cannot bypass the configured interval.
- VibeSave Admin ad cards derive Live from the saved copy, a selected page, ad code and a passed sandboxed load check (image banners: every image displayed); unsaved edits are never Live, and Live never means paid delivery.

- Admin card monitors include an HTTPS base for relative resources and refresh after saved settings load, preventing data-frame URL failures and stale readiness statuses.
- Duplicate-code warnings use normalized full code, script addresses and meta tags in both the saved Admin draft and server checker; they never block saving or remove an ad card.
- Ad saves are blocked only by URL/format errors on cards whose code or display changed; provider HTTP refusals (403/404) are warnings, because ad hosts refuse automated checks for code that works in browsers and a stale card must not block other edits.
- The Admin ad save decision lives in `prepareAdNetworkSave`, used by the save route and by `src/test/vibesave-admin-ad-save.e2e.test.js`, which drives the real panel template; keep both on that one function so the test cannot drift from what the server does.
- The Admin AdSense checklist is read-only: the owner-verified `adsense-readiness` action evaluates saved files plus live files the Admin browser reports (bounded, shown only to that owner) through `checkAdsenseReadiness`; unreadable live files and Google's own review are "Check yourself", never Ready.
- Privacy Policy, About and Contact Us are real addresses (/privacy-policy, /about, /contact) rendered by `InfoPage`, and the home page's written help lives in `HomeGuide`; the AdSense checklist reads App plus HomeGuide, so keep footer links as plain `href`s and the guide in that file.

- VibeSave resolves public X video posts through a project-session-authenticated function and two fixed provider endpoints tried in order, so one service being down does not stop downloads; only HTTPS video.twimg.com MP4s and X video-folder MP4s on fred-x.global.ssl.fastly.net are accepted, preventing arbitrary server fetches and fake sample downloads.
- VibeSave opaque previews send project session tokens in bounded request bodies to avoid dev preflight interception; published apps retain bearer headers for compatibility, and both paths verify the same project session.
- VibeSave download analytics are recorded server-side in service-only `vibesave_download_events` (platform, outcome, short reason; no links or visitor data) by `runVibesaveLookup`, so ad blockers and hosted-app sandboxes can't hide attempts.
- VibeSave APK metadata is service-only in project_secrets, bytes use project Storage API keys outside the public bucket, and project-apk verifies the project admin on every mutation; only the active APK is publicly downloadable.
- TikTok resolution tries fixed Tikmate, Tikwm and Cobalt endpoints in order; short-link expansion validates every redirect remains HTTPS on TikTok, preventing arbitrary server fetching.
- VibeSave install analytics go to service-only `vibesave_install_events` (event click/instructions/installed + browser guide name only) via the anonymous, IP-limited `vibesave-install-event` project function; Admin totals ride on owner-only `install-get`, so no new admin route or visitor data is needed.
