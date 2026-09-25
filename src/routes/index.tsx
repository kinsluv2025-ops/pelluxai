import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getMyAdminRoles } from "@/lib/admin.functions";
import {
  MessageSquare,
  ImageIcon,
  PlaySquare,
  LayoutGrid,
  ArrowRight,
  Search,
  ShieldCheck,
  Send,
  Settings,
  Wand2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import brandMark from "@/assets/click-ai-mark.png";

import { SITE_URL as __SITE } from "@/lib/site";
const SITE_URL = __SITE;
const OG_IMAGE = `${SITE_URL}/og-click-ai.jpg`;
const TITLE = "One Click AI — One workspace for every AI task";
const DESCRIPTION =
  "One Click AI is one dark, multimodal workspace for AI chat, image generation, video generation and code. Multi-model, multimodal, limitless.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: SITE_URL },
      { property: "og:site_name", content: "One Click AI" },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "One Click AI multimodal AI workspace" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: SITE_URL + "/" }],
  }),
  component: Landing,
});

function ClickLogo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <img
        src={brandMark}
        alt="One Click AI"
        width={40}
        height={40}
        className="size-9 rounded-xl"
      />
      <span className="text-xl font-semibold tracking-tight">
        One Click <span className="text-gradient-brand">AI</span>
      </span>
    </span>
  );
}

const PILLARS = [
  { icon: MessageSquare, title: "Chat", body: "Ask anything", to: "/chat" },
  { icon: ImageIcon, title: "Image", body: "Create anything", to: "/images" },
  { icon: PlaySquare, title: "Video", body: "Imagine in motion", to: "/videos" },
  { icon: LayoutGrid, title: "More", body: "All in one place", to: "/ai-code-assistant" },
] as const;

const MODELS = ["GPT-5", "Claude 4.5", "Gemini 2.5", "Runway", "Flux", "and more"];

/** Header actions that follow the visitor's sign-in state. */
function AuthNav() {
  const [state, setState] = useState<"loading" | "out" | "in">("loading");
  const [isAdmin, setIsAdmin] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!active) return;
      if (!data.user) {
        setState("out");
        return;
      }
      setState("in");
      try {
        const res = await getMyAdminRoles();
        if (active) setIsAdmin((res?.roles.length ?? 0) > 0);
      } catch {
        if (active) setIsAdmin(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    setState("out");
    setIsAdmin(false);
    toast.success("Signed out.");
    void navigate({ to: "/auth", search: { mode: "signin" }, replace: true });
  }

  if (state === "in") {
    return (
      <div className="flex items-center gap-2">
        {isAdmin && (
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/admin">
              <ShieldCheck className="size-4" aria-hidden />
              Admin
            </Link>
          </Button>
        )}
        <Button asChild size="sm">
          <Link to="/chat" search={{ c: undefined }}>
            Open workspace
          </Link>
        </Button>
        <Button variant="ghost" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Button asChild variant="ghost" size="sm">
        <Link to="/playground">Free playground</Link>
      </Button>
      <Button asChild variant="ghost" size="sm">
        <Link to="/auth" search={{ mode: "signin" }}>
          Sign in
        </Link>
      </Button>
      <Button asChild size="sm">
        <Link to="/auth" search={{ mode: "signup" }}>
          Start creating
        </Link>
      </Button>
    </div>
  );
}

function Landing() {
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      {/* Ambient brand glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-brand-violet/20 blur-[120px]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute right-0 top-1/3 h-[380px] w-[380px] rounded-full bg-brand-cyan/10 blur-[120px]"
      />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-6">
        <ClickLogo />
        <AuthNav />
      </header>

      <main className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-10 lg:pt-12">
        <section>
          <h1 className="text-[clamp(3rem,14vw,6.5rem)] font-semibold leading-[0.92] tracking-tight">
            <span className="text-foreground">One Click </span>
            <span className="text-gradient-brand">AI</span>
          </h1>
          <p className="mt-3 text-[clamp(1.05rem,4.4vw,1.75rem)] text-muted-foreground">
            One workspace for every AI task
          </p>

          <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4">
            {PILLARS.map((p) => (
              <li key={p.title}>
                <Link to={p.to} className="group block rounded-xl transition-opacity hover:opacity-90">
                  <span className="grid size-9 place-items-center rounded-xl border border-border bg-card/70 transition-colors group-hover:border-brand-cyan">
                    <p.icon className="size-4 text-brand-cyan" aria-hidden />
                  </span>
                  <p className="mt-2.5 text-sm font-semibold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{p.body}</p>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg" className="gap-2 shadow-[var(--glow-brand)]">
              <Link to="/auth" search={{ mode: "signup" }}>
                Start creating <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-4 py-2.5 text-sm">
              <Wand2 className="size-4 text-brand-violet" aria-hidden />
              Multi-model. Multimodal. <span className="text-brand-cyan">Limitless.</span>
            </span>
          </div>

          <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            Your data. Your rules. Private by design.
          </p>
        </section>

        <WorkspacePreview />
      </main>

      <section className="relative mx-auto max-w-6xl px-5 pb-16">
        <p className="inline-flex items-center gap-2 rounded-full border border-brand-violet/40 bg-brand-violet/10 px-5 py-2.5 text-sm">
          <span className="text-gradient-brand font-semibold">One click.</span>
          <span className="text-muted-foreground">Infinite possibilities.</span>
        </p>
      </section>

      <footer className="relative border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground">
          <span>© {new Date().getFullYear()} One Click AI</span>
          <span className="flex gap-4">
            <Link to="/playground" className="hover:text-foreground">
              Playground
            </Link>
            <Link to="/docs/api" className="hover:text-foreground">
              API docs
            </Link>
            <Link to="/auth" search={{ mode: "signin" }} className="hover:text-foreground">
              Sign in
            </Link>
          </span>
        </div>
      </footer>
    </div>
  );
}

/** Decorative product mock of the One Click AI workspace. */
function WorkspacePreview() {
  return (
    <div
      aria-hidden
      className="rounded-3xl border border-border bg-[image:var(--gradient-surface)] p-3 shadow-[var(--glow-brand)]"
    >
      <div className="flex items-center justify-between rounded-2xl border border-border/70 bg-background/60 px-3 py-2">
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <LayoutGrid className="size-3.5" aria-hidden /> Workspace
        </span>
        <span className="flex items-center gap-2 rounded-lg border border-border px-2 py-1 text-[10px] text-muted-foreground">
          <Search className="size-3" aria-hidden /> Search anything…
        </span>
      </div>

      <div className="mt-3 flex gap-3">
        <nav className="hidden shrink-0 flex-col items-center gap-3 rounded-2xl border border-border/70 bg-background/50 p-2 sm:flex">
          <img src={brandMark} alt="" width={28} height={28} className="size-6 rounded-md" />
          {[MessageSquare, ImageIcon, PlaySquare, LayoutGrid, Settings].map((Icon, i) => (
            <Icon key={i} className="size-4 text-muted-foreground" aria-hidden />
          ))}
        </nav>

        <div className="grid flex-1 gap-3 sm:grid-cols-3">
          <MockCard icon={MessageSquare} title="Chat">
            <p className="ml-auto max-w-[85%] rounded-xl bg-secondary px-2.5 py-2 text-[10px] leading-relaxed">
              Explain quantum computing in simple terms.
            </p>
            <p className="mt-2 max-w-[92%] rounded-xl border border-border px-2.5 py-2 text-[10px] leading-relaxed text-muted-foreground">
              Quantum computing uses qubits that can exist in multiple states at once, allowing
              powerful parallel processing…
            </p>
            <div className="mt-3 flex items-center justify-between rounded-xl border border-border px-2.5 py-2 text-[10px] text-muted-foreground">
              Message One Click AI…
              <Send className="size-3 text-brand-violet" aria-hidden />
            </div>
          </MockCard>

          <MockCard icon={ImageIcon} title="Image">
            <div className="h-24 rounded-xl bg-[linear-gradient(160deg,oklch(0.45_0.18_300),oklch(0.35_0.12_250)_60%,oklch(0.6_0.14_40))]" />
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
              Futuristic city on a cliff at sunset, cinematic lighting.
            </p>
            <div className="mt-2 rounded-lg bg-brand-violet/80 px-2 py-1.5 text-center text-[10px] font-medium text-primary-foreground">
              Generate
            </div>
            <div className="mt-2 flex gap-1.5 text-[9px] text-muted-foreground">
              {["1:1", "16:9", "9:16", "…"].map((r) => (
                <span key={r} className="rounded border border-border px-1.5 py-0.5">
                  {r}
                </span>
              ))}
            </div>
          </MockCard>

          <MockCard icon={PlaySquare} title="Video">
            <div className="grid h-24 place-items-center rounded-xl bg-[linear-gradient(160deg,oklch(0.3_0.09_260),oklch(0.5_0.1_300))]">
              <span className="grid size-7 place-items-center rounded-full bg-background/70">
                <PlaySquare className="size-3.5 text-foreground" aria-hidden />
              </span>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
              Astronaut exploring an alien planet, ultra realistic.
            </p>
            <div className="mt-2 flex items-center gap-1.5 text-[9px] text-muted-foreground">
              <span className="rounded border border-border px-1.5 py-0.5">8s</span>
              <span className="rounded border border-border px-1.5 py-0.5">16:9</span>
              <span className="ml-auto rounded bg-brand-cyan/80 px-2 py-0.5 font-medium text-accent-foreground">
                Generate
              </span>
            </div>
          </MockCard>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-border/70 bg-background/50 px-3 py-2 text-[10px] text-muted-foreground">
        <span>Powered by leading models</span>
        {MODELS.map((m) => (
          <span key={m}>{m}</span>
        ))}
      </div>
    </div>
  );
}

const MOCK_ROUTES = { Chat: "/chat", Image: "/images", Video: "/videos" } as const;

function MockCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof MessageSquare;
  title: keyof typeof MOCK_ROUTES;
  children: React.ReactNode;
}) {
  return (
    <Link
      to={MOCK_ROUTES[title]}
      tabIndex={-1}
      className="block rounded-2xl border border-border bg-card/70 p-2.5 transition-colors hover:border-brand-violet"
    >
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium">
        <Icon className="size-3.5 text-brand-violet" aria-hidden />
        {title}
      </p>
      {children}
    </Link>
  );
}
