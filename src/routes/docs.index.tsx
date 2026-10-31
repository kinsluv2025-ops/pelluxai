import { createFileRoute, Link } from "@tanstack/react-router";

import { BrandLogo } from "@/components/brand-logo";

export const Route = createFileRoute("/docs/")({
  head: () => ({
    meta: [
      { title: "Docs — Pellux AI" },
      {
        name: "description",
        content: "Guides for Pellux AI projects: importing, sign-in SDK, domains, project functions, MCP, LiveKit and publishing.",
      },
      { property: "og:title", content: "Pellux AI Docs" },
      {
        property: "og:description",
        content: "Step-by-step guides to build, import, secure and publish apps with Pellux AI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DocsHub,
});

type Guide = { id: string; title: string; intro: string; steps: string[]; code?: string };

const GUIDES: Guide[] = [
  {
    id: "start",
    title: "Getting started",
    intro: "Create, import and preview projects.",
    steps: [
      "Open Projects → Create to start from a prompt, or Import to bring a GitHub repo, ZIP or folder.",
      "Make sure the src/ folder is included — Pellux compiles React, TypeScript and Tailwind right in the preview.",
      "Use the Desktop / Tablet / Mobile buttons to check every screen size.",
      "Download a ZIP any time and run it on your computer with npm install and npm run dev.",
    ],
  },
  {
    id: "auth",
    title: "Sign-in for your project (PelluxAuth)",
    intro: "Add accounts to any project with one script — email, phone, Google and Apple.",
    steps: [
      "Turn on the methods you want in project Settings → Auth.",
      "Google uses Pellux AI (default) right away. Switch to My own Google keys to show your brand.",
      "Email verification sends a 6-digit code from noreply@pelluxai.com; password resets work the same way.",
      "See, search, export or remove users in Settings → Admin.",
    ],
    code: `<script src="https://pelluxai.com/pellux-auth.js" data-project="YOUR_PROJECT_ID"></script>
<script type="module">
  const auth = window.PelluxAuth;
  auth.onChange((user) => console.log("user:", user));
  const current = await auth.ready;               // signed-in user or null

  // Sign up (email or "+15551234567" phone)
  const r = await auth.signUp("me@example.com", "password123", "My Name");
  if (r.verificationRequired) {
    await auth.verifyEmail("me@example.com", "123456");  // 6-digit code
    // await auth.resendCode("me@example.com");
  }

  await auth.signIn("me@example.com", "password123");
  await auth.signInWithGoogle();                  // or auth.signInWithApple()

  await auth.requestPasswordReset("me@example.com");
  await auth.resetPassword("me@example.com", "123456", "newPassword123");

  const user = await auth.getUser();
  await auth.signOut();
</script>`,
  },
  {
    id: "google",
    title: "Your own Google sign-in keys",
    intro: "Optional — only if you want your app name on the Google screen.",
    steps: [
      "Go to console.cloud.google.com → APIs & Services → Credentials → Create OAuth client ID (Web application).",
      "Add the redirect URL shown in Settings → Auth to Authorized redirect URIs.",
      "Paste the Client ID and Client Secret into Settings → Auth → My own Google keys and save.",
    ],
  },
  {
    id: "domains",
    title: "Custom domains & DNS",
    intro: "Show your published project on your own web address.",
    steps: [
      "Publish the project first, then open Settings → Domains & DNS and add your domain.",
      "At your domain seller (Cloudflare, Namecheap, GoDaddy…) add the records shown — CNAME for www/app, A record for the main domain.",
      "Click Check DNS. Changes usually take 5–30 minutes, sometimes up to 48 hours.",
      "Secure https is set up automatically once the domain is connected.",
    ],
  },
  {
    id: "functions",
    title: "Project functions (server code)",
    intro: "Run private logic — bots, balances, trading — without exposing secret keys.",
    steps: [
      "Available functions: bot-control, bot-tick and lbank-balance.",
      "Call them from a signed-in page with PelluxAuth.invoke, or over HTTP with the user's session token.",
      "Each signed-in account has its own saved settings and stats.",
      "Keep exchange or payment secrets on the server — never in the app's code.",
    ],
    code: `// In the browser (after PelluxAuth sign-in)
const status = await PelluxAuth.invoke("bot-control", { action: "status" });

# From a terminal
curl -X POST https://pelluxai.com/api/public/project-fn/YOUR_PROJECT_ID/bot-control \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer YOUR_SESSION_TOKEN" \\
  -d '{"action":"status"}'`,
  },
  {
    id: "other",
    title: "Projects from other platforms",
    intro: "What to change so imported apps start working.",
    steps: [
      "Supabase: Settings → Supabase, paste the project URL and publishable key.",
      "Own server (Node, Python, Go): replace localhost addresses and allow pelluxai.com in CORS.",
      "Firebase: add pelluxai.com and your domain to Authorized domains.",
      "Clerk / Auth0: add pelluxai.com/p/your-slug to allowed callback URLs — or switch to PelluxAuth.",
      "Stripe, Mapbox, Algolia: public keys work as-is; never put secret keys in code.",
    ],
  },
  {
    id: "mcp",
    title: "MCP — connect Cursor, Claude & VS Code",
    intro: "Use Pellux AI tools from your code editor.",
    steps: [
      "Add the server below to your editor's MCP settings.",
      "Sign in with your Pellux account when the editor asks — access is secured with OAuth.",
    ],
    code: `{
  "mcpServers": {
    "pellux": { "url": "https://pelluxai.com/mcp" }
  }
}`,
  },
  {
    id: "api",
    title: "Developer API",
    intro: "Chat and image generation from your own apps.",
    steps: [
      "Create a key in Dashboard → Developer API.",
      "Send it as Authorization: Bearer YOUR_KEY. Full endpoint list is on the API page.",
    ],
  },
  {
    id: "live",
    title: "Live voice & video",
    intro: "Real-time voice and video rooms powered by Pellux Live.",
    steps: [
      "Subscribe to the Live developer plan in Pricing.",
      "Request a room token from /api/public/v1/livekit/token with your Developer API key, then join from your app.",
    ],
  },
  {
    id: "publish",
    title: "Publish & go live",
    intro: "Share your app with the world.",
    steps: [
      "Click Publish to get pelluxai.com/p/your-slug. Unpublish any time.",
      "Connect a custom domain and watch sign-ups in Settings → Admin.",
      "Republish after changes so visitors see the latest version.",
    ],
  },
];

function DocsHub() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/"><BrandLogo /></Link>
          <Link to="/docs/api" className="text-sm text-muted-foreground hover:text-foreground">API reference →</Link>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-[200px_1fr]">
        <nav className="md:sticky md:top-6 md:self-start">
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Guides</p>
          <ul className="flex flex-wrap gap-2 md:flex-col md:gap-1">
            {GUIDES.map((g) => (
              <li key={g.id}>
                <a href={`#${g.id}`} className="text-sm text-muted-foreground hover:text-foreground">{g.title}</a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="space-y-10">
          <div>
            <h1 className="text-3xl font-semibold">Pellux AI Docs</h1>
            <p className="mt-2 text-muted-foreground">Everything you need to build, import, secure and publish apps.</p>
          </div>
          {GUIDES.map((g) => (
            <section key={g.id} id={g.id} className="scroll-mt-6 rounded-lg border border-border bg-card p-5">
              <h2 className="text-xl font-semibold">{g.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{g.intro}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
                {g.steps.map((s) => <li key={s}>{s}</li>)}
              </ol>
              {g.code && (
                <pre className="mt-4 overflow-x-auto rounded-md bg-muted p-3 text-xs"><code>{g.code}</code></pre>
              )}
              {g.id === "api" && (
                <Link to="/docs/api" className="mt-3 inline-block text-sm text-primary hover:underline">Open API reference →</Link>
              )}
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
