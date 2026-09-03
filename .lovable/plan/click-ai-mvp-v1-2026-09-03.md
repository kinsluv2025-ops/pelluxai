# Click AI — MVP v1

A dark-first, multimodal AI workspace: chat, image studio, video studio, code studio, project builder, history, settings — with accounts, per-user data isolation, and all AI calls made server-side.

Security note first: you pasted an account password in chat. I will not hardcode it anywhere. Sign up `Kinsluv2025@gmail.com` through the app's normal sign-up, then I grant that account SUPER_ADMIN in the database. Change the password right after first sign-in (Settings → Security → Change password, added in this pass), since it is now in chat history.

## Current state (already in place)

- Database is live: `profiles`, `conversations`, `messages`, `projects`, `project_files`, `generations`, `api_usage`, `user_roles`, `admin_audit_logs`, `project_versions`, `project_version_files`, with RLS, grants, role helper functions, and a profile-creation trigger.
- Public landing page at `/` and an email/password `/auth` page exist and build cleanly.
- Everything else below is still to build: the app shell, all workspace routes, the server functions, provider adapters, and the admin panel.

## What gets built in this pass


**Shell and brand**
- Dark-first design system (deep neutral surfaces, one restrained accent, rounded cards, subtle borders, no heavy gradients), responsive sidebar + workspace shell, collapsible on mobile.
- Public landing page at `/` ("Meet Click AI"), with sign-in / start CTAs.
- Auth page: email/password sign up, sign in, password reset, session persistence, sign out. Profile row created on sign-up.
- Nav: Chat, Image Studio, Video Studio, Code, Projects, History, Settings. All app routes gated behind auth.

**Chat**
- Conversation list, new conversation, streaming assistant responses, markdown + syntax-highlighted code blocks with copy, regenerate, edit-and-resend, stop generation, model selector, empty-state suggestions, auto-scroll. Conversations and messages persist per user.

**Image Studio**
- Prompt, aspect ratio, size, count, model. Gallery of results with preview, download, copy prompt, delete, metadata. Generation records saved per user.

**Video Studio**
- Prompt, optional reference image, duration, aspect ratio, model. Asynchronous job model: create job → status polling → preview or error with retry. If no video provider is configured, it shows an honest "Video generation is not configured yet" state — never a fake success.

**Code Studio**
- File tree + Monaco editor + tabs + AI assistant panel. Create / rename / delete / save files, copy, download. AI actions: explain, debug, refactor, generate, tests, README — operating on the selected file with project context.

**Project Builder + Workspace**
- Describe an app in natural language → AI returns a validated structured file set (no shell commands, ever). Project list, then a workspace with file tree, Monaco editor, and project AI chat that returns CREATE/UPDATE/DELETE/RENAME file operations with a change-review step before applying.
- Preview panel in v1 renders static/HTML-safe previews in a sandboxed iframe. Real install/build/run of generated apps is Phase 2 and needs isolated execution infrastructure outside this app — I will not fake it.

**History and Settings**
- History: unified view of conversations, image/video generations, projects.
- Settings: Account (display name, avatar, email), Appearance, AI defaults (default text/image/video model), Usage (requests, tokens, generations, cost estimate with date filters), Security/sign out, change password.

**Admin (Phase 2.5, included here in reduced form)**
- `/admin` with server-enforced role check: Dashboard (real metrics), Users, Conversations (metadata only), Projects, Generations, Usage, Providers (configured / not configured status only — never secret values), Errors, Audit Logs, Settings.
- Roles: SUPER_ADMIN, ADMIN, SUPPORT, MODERATOR, ANALYST in a separate roles table, checked server-side. Destructive actions confirm and write audit records.

## Technical approach

- Stack is fixed: TanStack Start (React + TypeScript + Vite + Tailwind). Pages are file routes under `src/routes`, protected ones under `_authenticated/`; there is no `src/pages` or `App.tsx` router.
- Backend: Lovable Cloud (managed Postgres + auth + secrets). Server logic runs as typed server functions rather than separate edge functions — same security boundary, same "secrets never reach the browser" rule. Endpoints: chat (streaming), images, videos create/status, code assist, project generate, project file ops, admin queries.
- AI: routed through the Lovable AI Gateway by default for text, image, and code, behind `TextProvider` / `ImageProvider` / `VideoProvider` interfaces with adapters, so a provider can be swapped without touching the UI. Video has no default provider — its adapter reports "not configured" until a key is added.
- Database tables: `profiles`, `conversations`, `messages`, `projects`, `project_files`, `generations`, `api_usage`, plus `user_roles`, `admin_audit_logs`, `project_versions`, `project_version_files`. Every user-owned row carries `user_id`, RLS on, policies scoped to `auth.uid()`, grants issued per table. Identity always derived from the session — never from a client-sent `user_id`.
- Validation and safety: zod on every server input, request size limits, path validation for file operations (no absolute paths, no `..`, no hidden system paths), per-file and per-project size caps, rate-limit foundation on AI endpoints, no shell execution anywhere.
- Docs: README with environment variable documentation, endpoint documentation, local development and production deployment notes. Secrets live in the platform secret manager, not in source.

## Build order

1. Design system, shell, landing, auth, database + RLS.
2. Chat with streaming and persistence.
3. Image Studio, Video Studio (with configuration state).
4. Code Studio with Monaco.
5. Project Builder and workspace with change review + versions.
6. History, Settings, Usage.
7. Admin panel with roles and audit logs.

The app stays working after each step.

## Out of scope here (Phase 2 / Phase 3)

Real sandboxed build-and-run of generated apps, live preview gateway, log streaming from containers, resource limits, cleanup workers, publishing/deployment, payments. These need a separate isolated execution service; I will keep the `SandboxProvider` seam in place so it can be added later without a rewrite.
