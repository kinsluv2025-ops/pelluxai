import { createFileRoute, Link } from "@tanstack/react-router";

import { API_BASE } from "@/lib/site";
import { BrandLogo } from "@/components/brand-logo";
const BASE = API_BASE;

export const Route = createFileRoute("/docs/api")({
  head: () => ({
    meta: [
      { title: "Developer API docs — Pellux AI" },
      {
        name: "description",
        content: "Use Pellux AI chat and image generation from your own apps with a personal Developer API key.",
      },
      { property: "og:title", content: "Developer API docs — Pellux AI" },
      {
        property: "og:description",
        content: "Endpoints, headers, request bodies and error codes for the Pellux AI Developer API.",
      },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ApiDocs,
});

const ENDPOINTS = [
  {
    method: "POST",
    path: "/chat/completions",
    summary: "Send a conversation and get Pellux AI's reply.",
    body: `{
  "messages": [
    { "role": "user", "content": "Hello" }
  ]
}`,
    rules: "1–100 messages. role is system, developer, user or assistant. Include at least one user message. Optional model and stream fields support OpenAI-compatible clients.",
    response: `{ "id": "chatcmpl-…", "object": "chat.completion", "model": "pellux-1", "choices": [{ "index": 0, "message": { "role": "assistant", "content": "Hi! How can I help?" }, "finish_reason": "stop" }] }`,
  },
  {
    method: "POST",
    path: "/images",
    summary: "Generate an image from a text prompt. It is also saved to your Image Studio gallery.",
    body: `{
  "prompt": "A neon city at night",
  "size": "1024x1024",
  "negativePrompt": "blurry"
}`,
    rules: 'prompt 1–4,000 characters. size is optional: "1024x1024", "1536x1024" or "1024x1536".',
    response: `{ "id": "4c95…", "url": "data:image/png;base64,…", "model": "…" }`,
  },
  {
    method: "POST",
    path: "/livekit/token",
    summary:
      "Get a token to join a live voice and video room (3-day free trial, then $18/month or $180/year). Connect with any LiveKit client SDK using the returned url and token.",
    body: `{
  "room": "support-call",
  "name": "alice",
  "ttl_seconds": 3600
}`,
    rules: "room: letters, numbers, - and _ (1–64). name and ttl_seconds (60–86400) are optional. Returns 402 without an active plan.",
    response: `{ "url": "wss://…", "token": "eyJ…", "room": "u1a2b3c4d-support-call" }`,
  },
];

const ERRORS = [
  ["400", "The body is not valid JSON or doesn't match the shape above."],
  ["401", "Missing, invalid or revoked API key."],
  ["402", "AI credits are used up."],
  ["413", "Request body is too large."],
  ["429", "Rate limit reached — wait a moment and retry."],
  ["502 / 503", "The AI service is busy or not set up. Retry later."],
];

function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-auto rounded-lg border border-border bg-background p-3 text-[12px] leading-relaxed text-muted-foreground">
      {children}
    </pre>
  );
}

function ApiDocs() {
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-2">
        <Link to="/" aria-label="Pellux AI home" className="mb-5 inline-flex">
          <BrandLogo imageClassName="h-12 max-w-40" />
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">Developer API</h1>
        <p className="text-sm text-muted-foreground">
          Call Pellux AI from your own apps, scripts or servers. Create a key on the{" "}
          <Link to="/developer" className="text-primary underline">Developer API key</Link> page — it
          is shown only once, so store it safely and never put it in public website code.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Base URL</h2>
        <Code>{BASE}</Code>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Required headers</h2>
        <div className="overflow-hidden rounded-lg border border-border text-sm">
          {[
            ["Authorization", "Bearer clk_live_…  (or send x-api-key: clk_live_…)"],
            ["Content-Type", "application/json"],
          ].map(([h, v]) => (
            <div key={h} className="grid grid-cols-[140px_1fr] border-b border-border last:border-0">
              <span className="bg-card p-2 font-mono text-xs">{h}</span>
              <span className="p-2 font-mono text-xs text-muted-foreground">{v}</span>
            </div>
          ))}
        </div>
      </section>

      {ENDPOINTS.map((e) => (
        <section key={e.path} className="space-y-3 rounded-xl border border-border bg-card p-4">
          <h2 className="font-mono text-base">
            <span className="mr-2 rounded bg-primary/15 px-1.5 py-0.5 text-xs text-primary">{e.method}</span>
            {e.path}
          </h2>
          <p className="text-sm text-muted-foreground">{e.summary}</p>
          <p className="text-xs font-medium">Request body</p>
          <Code>{e.body}</Code>
          <p className="text-xs text-muted-foreground">{e.rules}</p>
          <p className="text-xs font-medium">Response</p>
          <Code>{e.response}</Code>
          <p className="text-xs font-medium">Example</p>
          <Code>{`curl -X POST ${BASE}${e.path} \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${e.body.replace(/\s*\n\s*/g, " ")}'`}</Code>
        </section>
      ))}

      <section className="space-y-3">
        <h2 className="text-lg font-medium">JavaScript</h2>
        <Code>{`const res = await fetch("${BASE}/chat/completions", {
  method: "POST",
  headers: {
    Authorization: "Bearer " + process.env.CLICK_AI_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ messages: [{ role: "user", content: "Hello" }] }),
});
const result = await res.json();
const reply = result.choices?.[0]?.message?.content;`}</Code>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 text-sm">
        No key yet? Try the same models free in the{" "}
        <Link to="/playground" className="underline">
          public playground
        </Link>{" "}
        — no account required.
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Errors</h2>
        <p className="text-sm text-muted-foreground">
          Errors return <code>{`{ "error": "message" }`}</code> with one of these status codes.
        </p>
        <div className="overflow-hidden rounded-lg border border-border text-sm">
          {ERRORS.map(([code, text]) => (
            <div key={code} className="grid grid-cols-[100px_1fr] border-b border-border last:border-0">
              <span className="bg-card p-2 font-mono text-xs">{code}</span>
              <span className="p-2 text-xs text-muted-foreground">{text}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
