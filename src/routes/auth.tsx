import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/brand-logo";
import { useServerFn } from "@tanstack/react-start";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/ui/input-otp";
import { startSignup } from "@/lib/signup-code.functions";

// mode stays optional so a bare /auth renders directly instead of redirecting first.
type AuthSearch = { mode?: "signin" | "signup" | undefined; next?: string | undefined };

function safeNext(v: unknown): string | undefined {
  return typeof v === "string" && /^\/(?![\/\\])/.test(v) && !/[\\\s]/.test(v) ? v : undefined;
}

export const Route = createFileRoute("/auth")({
  // The entry screen must not wait on an extra lazy route download after updates.
  codeSplitGroupings: [],
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    mode: search["mode"] === "signup" ? "signup" : search["mode"] === "signin" ? "signin" : undefined,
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
  const sendSignupCode = useServerFn(startSignup);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function requestCode() {
    const r = await sendSignupCode({ data: { email, password, redirectTo: `${window.location.origin}/auth` } });
    if (!r.ok) throw new Error(r.error);
    setPendingEmail(email.trim().toLowerCase());
    setOtp("");
    setCooldown(60);
  }

  async function verifyCode(value: string) {
    if (!pendingEmail || value.length !== 6) return;
    setBusy(true);
    try {
      // The server never says whether the account already existed; try both code types.
      let { error } = await supabase.auth.verifyOtp({ email: pendingEmail, token: value, type: "signup" });
      if (error) ({ error } = await supabase.auth.verifyOtp({ email: pendingEmail, token: value, type: "email" }));
      if (error) throw new Error("That code is wrong or has expired.");
      toast.success("Email confirmed. Welcome to Pellux AI!");
      if (next) window.location.assign(next);
      else void navigate({ to: "/chat", search: { c: undefined }, replace: true });
    } catch (err) {
      setOtp("");
      toast.error(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onResend() {
    setBusy(true);
    try {
      await requestCode();
      toast.success("We sent you a new code.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not resend the code.");
    } finally {
      setBusy(false);
    }
  }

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

  const [method, setMethod] = useState<"email" | "phone">("email");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);

  async function onPhone(e: React.FormEvent) {
    e.preventDefault();
    if (isSignup && !agreed) return;
    setBusy(true);
    try {
      const num = phone.replace(/[\s-]/g, "");
      if (!codeSent) {
        const { error } = await supabase.auth.signInWithOtp({ phone: num });
        if (error) throw error;
        setCodeSent(true);
        toast.success("We sent a code by text message.");
      } else {
        const { error } = await supabase.auth.verifyOtp({ phone: num, token: code, type: "sms" });
        if (error) throw error;
        toast.success("Signed in.");
        if (next) window.location.assign(next);
        else void navigate({ to: "/chat", search: { c: undefined }, replace: true });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Phone sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onApple() {
    return onGoogle("apple");
  }

  async function onGoogle(provider: "google" | "apple" = "google") {
    setBusy(true);
    sessionStorage.setItem("pellux_next", next ?? "");
    const result = await lovable.auth.signInWithOAuth(provider, {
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
        await requestCode();
        toast.success("Check your email for a 6-digit code.");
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

  if (pendingEmail) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-5 py-12">
        <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 text-center">
          <Link to="/" aria-label="Pellux AI home" className="mb-6 flex justify-center">
            <BrandLogo imageClassName="h-20 max-w-56" />
          </Link>
          <h1 className="text-2xl font-semibold">Check your email</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We sent a 6-digit code to <span className="font-medium text-foreground">{pendingEmail}</span>
          </p>
          <div className="mt-6 flex justify-center">
            <InputOTP
              maxLength={6}
              value={otp}
              autoFocus
              disabled={busy}
              aria-label="Verification code"
              onChange={(v) => {
                const d = v.replace(/\D/g, "");
                setOtp(d);
                if (d.length === 6) void verifyCode(d);
              }}
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
              </InputOTPGroup>
              <InputOTPSeparator />
              <InputOTPGroup>
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
          </div>
          <Button className="mt-6 w-full" disabled={busy || otp.length !== 6} onClick={() => void verifyCode(otp)}>
            {busy ? "Please wait…" : "Verify email"}
          </Button>
          <p className="mt-4 text-sm text-muted-foreground">
            {cooldown > 0 ? (
              `Resend code in 0:${String(cooldown).padStart(2, "0")}`
            ) : (
              <button type="button" className="text-primary hover:underline" disabled={busy} onClick={() => void onResend()}>
                Resend code
              </button>
            )}
          </p>
          <button
            type="button"
            className="mt-2 text-sm text-muted-foreground hover:text-foreground"
            onClick={() => { setPendingEmail(null); setOtp(""); }}
          >
            Use a different email
          </button>
        </div>
      </main>
    );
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
          onClick={() => onGoogle()}
        >
          <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
            <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z" />
            <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
            <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8z" />
            <path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
          </svg>
          Continue with Google
        </Button>
        <Button type="button" variant="outline" className="mt-2 w-full gap-2" disabled={busy} onClick={onApple}>
          <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden="true">
            <path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 5c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" />
          </svg>
          Continue with Apple
        </Button>
        <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or continue with
          <span className="h-px flex-1 bg-border" />
        </div>
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
          {(["email", "phone"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMethod(m)}
              className={`rounded-md py-1.5 ${method === m ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
            >
              {m === "email" ? "Email" : "Phone"}
            </button>
          ))}
        </div>

        {method === "phone" && (
          <form onSubmit={onPhone} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="phone">Phone number</Label>
              <Input
                id="phone"
                type="tel"
                autoComplete="tel"
                placeholder="+1 555 123 4567"
                required
                pattern="\+[0-9 \-]{7,20}"
                value={phone}
                disabled={codeSent}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            {codeSent && (
              <div className="space-y-1.5">
                <Label htmlFor="code">Code from text message</Label>
                <Input id="code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
            )}
            {isSignup && (
              <label className="flex items-start gap-2 text-sm text-muted-foreground">
                <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
                <span>
                  I agree to the <Link to="/terms" target="_blank" className="text-primary hover:underline">Terms</Link> and{" "}
                  <Link to="/privacy" target="_blank" className="text-primary hover:underline">Privacy Policy</Link>.
                </span>
              </label>
            )}
            <Button type="submit" className="w-full" disabled={busy || (isSignup && !agreed)}>
              {busy ? "Please wait…" : codeSent ? "Verify code" : "Send code"}
            </Button>
          </form>
        )}

        <form onSubmit={onSubmit} className={method === "email" ? "space-y-4" : "hidden"}>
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
