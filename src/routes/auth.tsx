import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/brand-logo";

type AuthSearch = { mode: "signin" | "signup"; next?: string | undefined };

function safeNext(v: unknown): string | undefined {
  return typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : undefined;
}

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    mode: search["mode"] === "signup" ? "signup" : "signin",
    next: safeNext(search["next"]),
  }),
  head: () => ({
    meta: [
      { title: "Sign in to Pellux AI — Your AI workspace" },
      {
        name: "description",
        content:
          "Sign in or create a Pellux AI account to use AI chat, image generation, video generation and code tools in one workspace.",
      },
      { property: "og:title", content: "Sign in to Pellux AI" },
      {
        property: "og:description",
        content: "Access your Pellux AI workspace for chat, images, video and code.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { mode, next } = Route.useSearch();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const isSignup = mode === "signup";

  useEffect(() => {
    const go = () => {
      const saved = safeNext(sessionStorage.getItem("pellux_next")) ?? next;
      sessionStorage.removeItem("pellux_next");
      if (saved) window.location.assign(saved);
      else void navigate({ to: "/chat", search: { c: undefined }, replace: true });
    };
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session && sessionStorage.getItem("pellux_next") !== null) go();
    });
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" && sessionStorage.getItem("pellux_next") !== null) go();
    });
    return () => data.subscription.unsubscribe();
  }, [navigate, next]);

  async function onGoogle() {
    setBusy(true);
    sessionStorage.setItem("pellux_next", next ?? "");
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: `${window.location.origin}/auth`,
    });
    if (result.error) {
      sessionStorage.removeItem("pellux_next");
      toast.error(result.error instanceof Error ? result.error.message : "Google sign-in failed.");
      setBusy(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (isSignup) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}${next ?? "/"}` },
        });
        if (error) throw error;
        toast.success("Account created. Check your email if confirmation is required.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Welcome back.");
        if (next) window.location.assign(next);
        else void navigate({ to: "/chat", search: { c: undefined }, replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-5 py-12">
      <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6">
        <Link to="/" aria-label="Pellux AI home" className="mb-6 flex justify-center">
          <BrandLogo imageClassName="h-20 max-w-56" />
        </Link>
        <h1 className="text-2xl font-semibold">
          {isSignup ? "Create your Pellux AI account" : "Sign in to Pellux AI"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isSignup
            ? "Start creating with chat, images, video and code."
            : "Welcome back to your AI workspace."}
        </p>

        <Button
          type="button"
          variant="outline"
          className="mt-6 w-full gap-2"
          disabled={busy}
          onClick={onGoogle}
        >
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
          </svg>
          Continue with Google
        </Button>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or continue with email
          <span className="h-px flex-1 bg-border" />
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          {isSignup && (
            <label className="flex items-start gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                I agree to the{" "}
                <Link to="/terms" target="_blank" className="text-primary hover:underline">
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link to="/privacy" target="_blank" className="text-primary hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          )}
          <Button type="submit" className="w-full" disabled={busy || (isSignup && !agreed)}>
            {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
          </Button>
          {!isSignup && (
            <p className="text-xs text-muted-foreground">
              By signing in you accept our{" "}
              <Link to="/terms" className="hover:underline">Terms</Link> and{" "}
              <Link to="/privacy" className="hover:underline">Privacy Policy</Link>.
            </p>
          )}
        </form>

        <p className="mt-4 text-sm text-muted-foreground">
          {isSignup ? "Already have an account? " : "New to Pellux AI? "}
          <Link
            to="/auth"
            search={{ mode: isSignup ? "signin" : "signup" }}
            className="text-primary hover:underline"
          >
            {isSignup ? "Sign in" : "Create one"}
          </Link>
        </p>
        <p className="mt-2 text-sm">
          <Link to="/" className="text-muted-foreground hover:text-foreground">
            Back to home
          </Link>
        </p>
      </div>
    </main>
  );
}
