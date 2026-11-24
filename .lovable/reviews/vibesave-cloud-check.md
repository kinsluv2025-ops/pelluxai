# VibeSave Cloud connection review

Rule: Cloud-connected VibeSave must use its cloud account services everywhere, report actionable errors, and never report a failed or sample download as a successful saved download. Existing records and permissions remain unchanged.

Code inspected:
- Connected App startup health check, Retry Connection, background polling: returned only a generic failure and suggested starting a local server; now uses the Cloud error, serial backoff, and retains an open signed-in page during transient health failure.
- Sign-in, sign-up and session restoration: saved App and SignupPage use cloudFetch; shared adapter authenticates with project-auth. No local passwords or temporary accounts are used.
- Preview compiler and published compilation: connected marker disables temporary preview injection; preview requests use its current origin, published requests use Pellux Cloud.
- Profile and personal history: shared adapter reads app-data with project session; existing owner-scoped rules remain unchanged.
- Video lookup: previously returned a placeholder 503; now uses a project-session-authenticated function and fixed public X resolver. Unsupported/private/unavailable posts return explicit errors, never fake media.
- Download handler: previously saved history before checking video bytes and tried a sample fallback; now starts the actual browser download before saving history, reports save failure separately, and blocks simultaneous starts.
- Admin users/statistics: app-admin verifies owner rights on the server, and app-data applies account rules. No permission or settled record changes.
- Editor-only legacy temporary preview: remains explicitly demo-only and is not injected into connected projects.
- Original Express backend: retained as imported legacy source, not called in Cloud mode. No cloud scheduler or database function performs video downloads.

Validation: regression tests and browser checks are recorded in roadmap.md.