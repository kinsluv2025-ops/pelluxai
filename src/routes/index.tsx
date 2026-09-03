import { createFileRoute, Link } from "@tanstack/react-router";
import {
  MessageSquare,
  ImageIcon,
  Clapperboard,
  Code2,
  FolderKanban,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function ClickLogo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 font-display text-lg font-semibold", className)}>
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Sparkles className="h-4 w-4" aria-hidden />
      </span>
      Click AI
    </span>
  );
}

const SITE_URL = "https://intelligent-build-platform.lovable.app";
const OG_IMAGE = `${SITE_URL}/og-click-ai.jpg`;
const TITLE = "Click AI — AI Chat, Image, Video & Code Workspace";
const DESCRIPTION =
  "Click AI is one secure workspace for AI chat, image generation, video generation, coding help and full project builds. Start creating in seconds.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: SITE_URL },
      { property: "og:site_name", content: "Click AI" },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Click AI multimodal AI workspace" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: SITE_URL + "/" }],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: MessageSquare,
    title: "Ask anything",
    body: "Streaming conversations with markdown and syntax-highlighted code blocks.",
  },
  {
    icon: ImageIcon,
    title: "Create images",
    body: "Prompt, tune and manage a gallery of generated visuals from real image models.",
  },
  {
    icon: Clapperboard,
    title: "Generate video",
    body: "Asynchronous video jobs with live status tracking and preview playback.",
  },
  {
    icon: Code2,
    title: "Build with AI",
    body: "A real code editor with explain, debug, refactor and test generation.",
  },
  {
    icon: FolderKanban,
    title: "Create projects",
    body: "Describe an app and get structured, reviewable project files you can edit and preview.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <ClickLogo />
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to="/auth" search={{ mode: "signin" }}>Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/auth" search={{ mode: "signup" }}>
              Start Creating
            </Link>
          </Button>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-5 pb-16 pt-14 text-center sm:pt-24">
        <p className="mb-4 inline-flex rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
          Multimodal AI workspace
        </p>
        <h1 className="text-4xl font-semibold leading-tight sm:text-6xl">
          Click AI — One workspace for every AI task
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
          Chat, generate images and video, write code with AI assistance, and build complete
          projects — all in one secure, authenticated workspace.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" className="gap-2">
            <Link to="/auth" search={{ mode: "signup" }}>
              Start Creating <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href="#features">Explore Click AI</a>
          </Button>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 pb-24">
        <h2 className="mb-6 text-center text-2xl font-semibold">What you can build</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <article
              key={f.title}
              className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/50"
            >
              <f.icon className="h-5 w-5 text-primary" aria-hidden />
              <h3 className="mt-3 text-base font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.body}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} Click AI</span>
          <Link to="/auth" search={{ mode: "signin" }} className="hover:text-foreground">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
