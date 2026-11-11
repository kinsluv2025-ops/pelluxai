import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Copy, Download, Globe, Monitor, Smartphone, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";

const title = "Download Pellux AI — Phone, Desktop & Developer Tools";
const description = "Get Pellux AI on your phone or computer: add it to your home screen, install it on desktop, or connect from your code with the Pellux API.";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DownloadPage,
});

type InstallEvent = Event & { prompt: () => Promise<void> };

function DownloadPage() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [copied, setCopied] = useState(false);
  const [os, setOs] = useState<"ios" | "android" | "desktop">("desktop");

  useEffect(() => {
    const ua = navigator.userAgent;
    setOs(/iphone|ipad|ipod/i.test(ua) ? "ios" : /android/i.test(ua) ? "android" : "desktop");
    const h = (e: Event) => { e.preventDefault(); setPrompt(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);

  const copy = async () => {
    try { await navigator.clipboard.writeText("https://pelluxai.com"); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };

  const steps = {
    ios: ["Open pelluxai.com in Safari", "Tap the Share button", "Choose “Add to Home Screen”"],
    android: ["Open pelluxai.com in Chrome", "Tap the ⋮ menu", "Choose “Install app” or “Add to Home screen”"],
    desktop: ["Open pelluxai.com in Chrome or Edge", "Click the install icon in the address bar", "Pellux AI opens in its own window"],
  }[os];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← Pellux AI</Link>
        <h1 className="mt-6 text-3xl font-bold sm:text-4xl">Get Pellux AI</h1>
        <p className="mt-2 text-muted-foreground">Use Pellux AI anywhere — no app store needed.</p>

        <section className="mt-8 rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-3">
            {os === "desktop" ? <Monitor className="size-6 text-primary" /> : <Smartphone className="size-6 text-primary" />}
            <h2 className="text-xl font-semibold">Install on this {os === "desktop" ? "computer" : "phone"}</h2>
          </div>
          {prompt ? (
            <Button className="mt-4 w-full" size="lg" onClick={() => prompt.prompt()}><Download className="size-4" /> Install Pellux AI</Button>
          ) : (
            <ol className="mt-4 space-y-2 text-sm">
              {steps.map((s, i) => (
                <li key={s} className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">{i + 1}</span>{s}</li>
              ))}
            </ol>
          )}
        </section>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-5">
            <Globe className="size-5 text-primary" />
            <h3 className="mt-2 font-semibold">Use in your browser</h3>
            <p className="mt-1 text-sm text-muted-foreground">Works on any phone, tablet or computer.</p>
            <div className="mt-3 flex gap-2">
              <Button asChild size="sm"><Link to="/">Open Pellux AI</Link></Button>
              <Button size="sm" variant="outline" onClick={copy}>{copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? "Copied" : "Copy link"}</Button>
            </div>
          </section>
          <section className="rounded-2xl border border-border bg-card p-5">
            <Terminal className="size-5 text-primary" />
            <h3 className="mt-2 font-semibold">For developers</h3>
            <p className="mt-1 text-sm text-muted-foreground">Connect your apps and AI tools with the Pellux API and MCP.</p>
            <Button asChild size="sm" variant="outline" className="mt-3"><Link to="/docs/api">View API docs</Link></Button>
          </section>
        </div>
      </div>
    </main>
  );
}
