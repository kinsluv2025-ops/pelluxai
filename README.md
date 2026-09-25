# One Click AI

A multimodal AI workspace: chat, image studio, video studio, code studio, project
builder with sandbox-ready execution, admin console, and usage tracking.

## Architecture

```
ONE CLICK AI
├── Web app (TanStack Start + React + TypeScript + Tailwind)
├── Backend (Lovable Cloud / Postgres + Auth + RLS)
├── AI layer (provider-independent text / image / video adapters)
├── Code workspace (Monaco editor, file tree, AI assist)
├── Project builder (structured file generation + change review + versions)
├── Admin console (RBAC, users, providers, usage, audit logs)
└── Sandbox manager (E2B / Daytona adapters -> isolated execution -> live preview)
```

Request flow (secrets never reach the browser):

```
User -> One Click AI UI -> authenticated server function / API route -> Provider API -> response
```

## Routes

| Route | Purpose |
| --- | --- |
| `/` | Public landing page |
| `/auth` | Sign in / sign up (email + password) |
| `/chat` | Streaming AI chat with attachments + OCR |
| `/images` | Image generation studio |
| `/videos` | Async video jobs with realtime status + retries |
| `/code` | Monaco code studio with AI actions |
| `/projects`, `/projects/$id` | Project builder, files, versions, sandbox panel |
| `/history` | Unified conversation / generation / project history |
| `/settings` | Account, AI defaults, usage, password change |
| `/admin` | Dashboard, Users, Usage, Data, Providers, Audit logs |
| `POST /api/chat` | Authenticated streaming chat endpoint |

Everything except chat streaming uses typed server functions
(`src/lib/*.functions.ts`), all guarded by auth, zod validation and rate limits.

## Database

`profiles`, `conversations`, `messages`, `projects`, `project_files`,
`project_versions`, `project_version_files`, `generations`, `api_usage`,
`sandboxes`, `provider_settings`, `user_roles`, `admin_audit_logs`, `error_logs`.

RLS is enabled on every table, policies are scoped to `auth.uid()`, roles live in
`user_roles` (`SUPER_ADMIN`, `ADMIN`, `SUPPORT`, `MODERATOR`, `ANALYST`) and are
checked with security-definer helpers. Suspended users are blocked by restrictive
policies. SQL lives in `drizzle/migrations/`.

## Environment variables

Server-side only — see `.env.example`. Add real values as project secrets, never
in frontend code.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Backend access |
| `TEXT_AI_API_KEY` / `LOVABLE_API_KEY` | Chat, code, project generation |
| `IMAGE_AI_API_KEY` / `LOVABLE_API_KEY` | Image studio |
| `VIDEO_AI_API_KEY`, `VIDEO_API_BASE_URL` | Video studio (async REST vendor) |
| `SANDBOX_PROVIDER`, `E2B_API_KEY`, `E2B_TEMPLATE_ID` | Isolated execution (E2B) |
| `DAYTONA_API_KEY`, `DAYTONA_API_URL`, `DAYTONA_SNAPSHOT` | Isolated execution (Daytona) |

## Security rules

- No secret keys in the browser and no secret values shown in the admin UI.
- No arbitrary shell execution: sandboxes accept only approved runtime profiles
  (`static`, `node`, `vite`) and validated file paths.
- Per-user rate limits and body-size caps on every AI endpoint.
- Sensitive admin actions are written to `admin_audit_logs`.

## Development

```sh
npm i
npm run dev
```
