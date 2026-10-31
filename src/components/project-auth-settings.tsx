import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getProjectAuthSettings, saveProjectAuthSettings } from "@/lib/project-auth.functions";
import { SITE_URL } from "@/lib/site";

type Methods = { email: boolean; phone: boolean; google: boolean; apple: boolean };
const LABELS: Record<keyof Methods, string> = {
  email: "Email & password",
  phone: "Phone number",
  google: "Google",
  apple: "Apple",
};

export function ProjectAuthSettings({ projectId }: { projectId: string }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Methods>({ email: true, phone: true, google: true, apple: true });
  const [mode, setMode] = useState<"quick" | "custom">("quick");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [hasSecret, setHasSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const [verify, setVerify] = useState(false);
  const redirect = `${SITE_URL}/api/public/project-auth/google/callback`;

  useEffect(() => {
    getProjectAuthSettings({ data: { projectId } })
      .then((r) => {
        setM({ email: r.email, phone: r.phone, google: r.google, apple: r.apple });
        setClientId(r.googleClientId);
        setHasSecret(r.hasGoogleSecret);
        setVerify(r.requireEmailVerification);
        setMode(r.googleClientId ? "custom" : "quick");
      })
      .catch(() => toast.error("Could not load sign-in settings."))
      .finally(() => setLoading(false));
  }, [projectId]);

  const save = async () => {
    if (mode === "custom" && (!clientId.trim() || (!hasSecret && !secret.trim()))) {
      toast.error("Add both the Google Client ID and Client secret.");
      return;
    }
    setBusy(true);
    try {
      await saveProjectAuthSettings({
        data: {
          projectId,
          ...m,
          googleClientId: mode === "custom" ? clientId.trim() : "",
          ...(mode === "custom" && secret.trim() ? { googleClientSecret: secret.trim() } : {}),
          clearGoogle: mode === "quick",
          requireEmailVerification: verify,
        },
      });
      if (mode === "custom" && secret.trim()) setHasSecret(true);
      if (mode === "quick") setHasSecret(false);
      setSecret("");
      toast.success("Sign-in settings saved.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loader2 className="size-4 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-2">
        <div className="font-medium">Sign-up & login methods</div>
        <div className="divide-y divide-border rounded-md border border-border">
          {(Object.keys(LABELS) as (keyof Methods)[]).map((k) => (
            <label key={k} className="flex items-center justify-between px-3 py-2">
              <span>{LABELS[k]}</span>
              <Switch checked={m[k]} onCheckedChange={(v) => setM((s) => ({ ...s, [k]: v }))} aria-label={LABELS[k]} />
            </label>
          ))}
        </div>
      </div>

      {m.email && (
        <label className="flex items-start justify-between gap-3 rounded-md border border-border px-3 py-2">
          <span>
            <span className="block font-medium">Require verified email</span>
            <span className="block text-xs text-muted-foreground">
              New users get a 6-digit code by email and must enter it before signing in. "Forgot password" also emails a reset code.
            </span>
          </span>
          <Switch checked={verify} onCheckedChange={setVerify} aria-label="Require verified email" />
        </label>
      )}

      {m.google && (
        <div className="space-y-2">
          <div className="font-medium">Google keys</div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" variant={mode === "quick" ? "default" : "outline"} onClick={() => setMode("quick")}>
              Pellux AI (default)
            </Button>
            <Button size="sm" variant={mode === "custom" ? "default" : "outline"} onClick={() => setMode("custom")}>
              My own Google keys
            </Button>
          </div>
          {mode === "quick" ? (
            <p className="text-xs text-muted-foreground">Pellux AI sign-in is on by default and works right away. Switch to your own Google keys any time.</p>
          ) : (
            <div className="space-y-2 rounded-md border border-border p-3">
              <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
                <li>
                  Open{" "}
                  <a className="inline-flex items-center gap-0.5 text-primary underline" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
                    Google Cloud → Credentials <ExternalLink className="size-3" />
                  </a>
                  .
                </li>
                <li>Create credentials → OAuth client ID → Web application.</li>
                <li>Under "Authorized redirect URIs", paste this link:</li>
              </ol>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{redirect}</code>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Copy redirect link"
                  onClick={() => {
                    void navigator.clipboard.writeText(redirect);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">4. Click Create, then paste the Client ID and Client secret below.</p>
              <Input aria-label="Google Client ID" placeholder="1234-abc.apps.googleusercontent.com" value={clientId} onChange={(e) => setClientId(e.target.value)} />
              <Input
                aria-label="Google Client secret"
                type="password"
                placeholder={hasSecret ? "Saved — leave empty to keep it" : "GOCSPX-..."}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </div>
          )}
        </div>
      )}

      <Button size="sm" onClick={save} disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Save sign-in settings
      </Button>
    </div>
  );
}
