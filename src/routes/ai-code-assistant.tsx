import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Play, ShieldCheck, Sparkles, TerminalSquare } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { codeAssist } from "@/lib/app.functions";

import { SITE_URL as __SITE } from "@/lib/site";
const SITE_URL = __SITE;
const OG_IMAGE = `${SITE_URL}/og-click-ai.jpg`;
const TITLE = "AI Code Assistant — Generate, Explain and Run Code | One Click AI";
const DESCRIPTION =
  "Describe an app in plain English and One Click AI's AI code assistant writes it, runs it live in your browser, and can launch it in a real isolated sandbox preview.";

export const Route = createFileRoute("/ai-code-assistant")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${SITE_URL}/ai-code-assistant` },
      { property: "og:image", content: OG_IMAGE },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: `${SITE_URL}/ai-code-assistant` }],
  }),
  component: AiCodeAssistantPage,
});

const EXAMPLES = [
  "A pomodoro timer with start, pause and reset buttons",
  "A tip calculator with a bill amount, tip percent slider and split count",
  "A kanban board with three columns and drag-free move buttons",
];

/** Pulls the first fenced code block out of a Markdown answer. */
function extractCode(markdown: string) {
  const match = markdown.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return (match?.[1] ?? markdown).trim();
}

function toDocument(code: string) {
  if (/<html[\s>]/i.test(code)) return code;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${code}</body></html>`;
}

function AiCodeAssistantPage() {
  const [prompt, setPrompt] = useState(EXAMPLES[0]!);
  const [code, setCode] = useState("");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user)));
  }, []);

  const run = useMutation({
    mutationFn: async () => {
      const res = await codeAssist({
        data: {
          action: "generate",
          filename: "index.html",
          instruction: `Build this as ONE self-contained HTML file with inline CSS and vanilla JavaScript, no external requests: ${prompt}`,
        },
      });
      return extractCode(res.content);
    },
    onSuccess: setCode,
  });

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <Sparkles className="size-5 text-primary" aria-hidden /> One Click AI
        </Link>
        <Button asChild size="sm" variant="outline">
          <Link to="/auth" search={{ mode: "signin" }}>
            Sign in
          </Link>
        </Button>
      </header>

      <section className="mx-auto max-w-3xl px-5 pt-6 pb-10 text-center">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
          AI code assistant that writes, explains and runs your code
        </h1>
        <p className="mt-4 text-base text-muted-foreground sm:text-lg">
          Describe what you want in plain English. One Click AI generates a working app, executes it
          live in the preview below, and can promote it to a real isolated sandbox with its own URL
          when you build it as a project.
        </p>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-12">
        <div className="rounded-2xl border border-border bg-card p-4 sm:p-6">
          <label htmlFor="prompt" className="text-sm font-medium">
            Describe the app you want
          </label>
          <Textarea
            id="prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            className="mt-2"
            placeholder="A pomodoro timer with start, pause and reset"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setPrompt(example)}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
              >
                {example}
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {signedIn === false ? (
              <Button asChild>
                <Link to="/auth" search={{ mode: "signup" }}>
                  Sign in free to generate
                </Link>
              </Button>
            ) : (
              <Button
                onClick={() => run.mutate()}
                disabled={run.isPending || !prompt.trim() || signedIn === null}
              >
                {run.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Play className="size-4" />
                )}
                Generate &amp; run
              </Button>
            )}
            <Button asChild variant="outline">
              <Link to="/projects">Open in Projects for a real sandbox</Link>
            </Button>
          </div>

          {run.isError && (
            <p className="mt-3 text-sm text-destructive">
              {run.error instanceof Error ? run.error.message : "Generation failed."}
            </p>
          )}

          {code && (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <TerminalSquare className="size-4" aria-hidden /> Generated code
                </p>
                <pre className="max-h-[420px] overflow-auto rounded-xl border border-border bg-muted/40 p-3 text-xs">
                  <code>{code}</code>
                </pre>
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">Live preview</p>
                <iframe
                  title="Live preview of generated app"
                  sandbox="allow-scripts allow-modals"
                  srcDoc={toDocument(code)}
                  className="h-[420px] w-full rounded-xl border border-border bg-white"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 pb-16">
        <h2 className="text-xl font-semibold">How the sandbox preview works</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {[
            {
              title: "1. Describe",
              body: "Write a plain-English request. The assistant plans files, dependencies and structure before writing code.",
            },
            {
              title: "2. Execute",
              body: "Single-file apps run instantly in the isolated browser preview above — no install, no server access.",
            },
            {
              title: "3. Sandbox",
              body: "Multi-file projects run in an isolated container with a live preview URL, resource limits and automatic cleanup.",
            },
          ].map((step) => (
            <div key={step.title} className="rounded-xl border border-border bg-card p-4">
              <p className="font-medium">{step.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          Generated code never runs on One Click AI's servers. Browser previews are sandboxed and
          project runs happen inside a disposable external container.
        </p>
      </section>
    </main>
  );
}
