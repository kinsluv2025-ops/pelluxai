import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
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

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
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
