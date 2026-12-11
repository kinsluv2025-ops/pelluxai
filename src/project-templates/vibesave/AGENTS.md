- Keep saved VibeSave templates outside the workspace TypeScript graph and copy them to the project's own files; imports belong to that hosted app.
- VibeSave installation uses InstallApp and manifest-only metadata; projectInstallManifest scopes launch URLs to the project path or dedicated host, preserving page isolation without service workers.
- Optional scripts run only through per-purpose consent, with isolated revocable ad execution; managed ad saves preserve inert templates so future edits cannot bypass preferences.
- Cookie settings use the shared consent module and Google Consent Mode signals; basic server page-view counting remains separate from optional interaction tracking.

- APK management uses the owner-authenticated project-apk HTTP route and Storage API; public downloads expose only the active APK, never project secrets, and remain separate from Chrome installation.
