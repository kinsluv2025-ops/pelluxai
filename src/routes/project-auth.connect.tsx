import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { linkProjectSocialAccount } from "@/lib/project-auth.functions";

type S = { project: string; provider: "google" | "apple"; nonce: string };

export const Route = createFileRoute("/project-auth/connect")({
  validateSearch: (s: Record<string, unknown>): S => ({
    project: typeof s["project"] === "string" ? s["project"] : "",
    provider: s["provider"] === "apple" ? "apple" : "google",
    nonce: typeof s["nonce"] === "string" && /^[a-f0-9]{32,64}$/.test(s["nonce"]) ? s["nonce"] : "",
  }),
  head: () => ({
    meta: [
      { title: "Connect your account — Pellux AI" },
      { name: "description", content: "Sign in with Google or Apple to continue to the app." },
      { property: "og:title", content: "Connect your account — Pellux AI" },
      { property: "og:description", content: "Sign in with Google or Apple to continue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConnectPage,
});

function ConnectPage() {
  const search = Route.useSearch();
  // The provider redirect may drop query params; keep them across the round trip.
  const saved = (() => {
    try {
      return JSON.parse(sessionStorage.getItem("pellux_connect") || "null") as S | null;
    } catch {
      return null;
    }
  })();
  const project = search.project || saved?.project || "";
  const provider = search.project ? search.provider : saved?.provider || search.provider;
  const nonce = search.nonce || saved?.nonce || "";
  const [status, setStatus] = useState("Connecting…");
  const done = useRef(false);
  const label = provider === "apple" ? "Apple" : "Google";

  async function finish() {
    if (done.current) return;
    done.current = true;
    try {
      const r = await linkProjectSocialAccount({ data: { projectId: project, ...(nonce ? { nonce } : {}) } });
      sessionStorage.removeItem("pellux_connect");
      try {
        window.opener?.postMessage({ type: "pellux-auth", project, ...r }, "*");
      } catch {
        /* opener may be gone; the app picks up the login by itself */
      }
      setStatus("Signed in. You can close this window.");
      setTimeout(() => window.close(), 600);
    } catch (e) {
      done.current = false;
      setStatus(e instanceof Error ? e.message : "Could not sign in.");
    }
  }

  async function start() {
    if (!project) return setStatus("Missing project. Close this window and try again.");
    sessionStorage.setItem("pellux_connect", JSON.stringify({ project, provider, nonce }));
    // If already signed in to Pellux, link straight away.
    const { data } = await supabase.auth.getSession();
    if (data.session) return finish();
    const r = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: `${window.location.origin}/project-auth/connect`,
    });
    if (r.error) setStatus(r.error instanceof Error ? r.error.message : "Sign-in failed.");
    else if (!r.redirected) void finish();
  }

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session && sessionStorage.getItem("pellux_connect")) void finish();
      else setStatus("");
    });
    const { data } = supabase.auth.onAuthStateChange((ev) => {
      if (ev === "SIGNED_IN" && sessionStorage.getItem("pellux_connect")) void finish();
    });
    return () => data.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div className="w-full max-w-xs space-y-4 rounded-xl border border-border bg-card p-6 text-center">
        <h1 className="text-lg font-semibold">Continue with {label}</h1>
        {status && <p className="text-sm text-muted-foreground">{status}</p>}
        <Button className="w-full" onClick={start}>
          Continue with {label}
        </Button>
      </div>
    </main>
  );
}
