import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getProjectAuthSettings, saveProjectAuthSettings } from "@/lib/project-auth.functions";
import { SITE_URL } from "@/lib/site";

type Methods = { email: boolean; phone: boolean; google: boolean; apple: boolean };
const LABELS: Partial<Record<keyof Methods, string>> = {
  email: "Email & password",
  google: "Google",
  phone: "Phone (SMS code via your Twilio)",
  apple: "Apple (your Apple Developer account)",
};

export function ProjectAuthSettings({ projectId }: { projectId: string }) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [m, setM] = useState<Methods>({ email: true, phone: false, google: true, apple: false });
  const [mode, setMode] = useState<"quick" | "custom">("quick");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [hasSecret, setHasSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const [verify, setVerify] = useState(false);
  const [tw, setTw] = useState({ sid: "", token: "", from: "", hasToken: false });
  const [ap, setAp] = useState({ services: "", team: "", keyId: "", key: "", hasKey: false });
  const [copiedApple, setCopiedApple] = useState(false);
  const appleRedirect = `${SITE_URL}/api/public/project-auth/apple/callback`;
  const redirect = `${SITE_URL}/api/public/project-auth/google/callback`;

  useEffect(() => {
    getProjectAuthSettings({ data: { projectId } })
      .then((r) => {
        setTw({ sid: r.twilioAccountSid, token: "", from: r.twilioFrom, hasToken: r.hasTwilioToken });
        setAp({ services: r.appleServicesId, team: r.appleTeamId, keyId: r.appleKeyId, key: "", hasKey: r.hasAppleKey });
        setM({
          email: r.email,
          google: r.google,
          phone: r.phone && Boolean(r.twilioAccountSid && r.twilioFrom && r.hasTwilioToken),
          apple: r.apple && Boolean(r.appleServicesId && r.appleTeamId && r.appleKeyId && r.hasAppleKey),
        });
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
          twilioAccountSid: tw.sid.trim(),
          twilioFrom: tw.from.trim(),
          ...(tw.token.trim() ? { twilioAuthToken: tw.token.trim() } : {}),
          appleServicesId: ap.services.trim(),
          appleTeamId: ap.team.trim(),
          appleKeyId: ap.keyId.trim(),
          ...(ap.key.trim() ? { applePrivateKey: ap.key.trim() } : {}),
        },
      });
      if (mode === "custom" && secret.trim()) setHasSecret(true);
      if (mode === "quick") setHasSecret(false);
      setSecret("");
      if (tw.token.trim()) setTw((t) => ({ ...t, token: "", hasToken: true }));
      if (ap.key.trim()) setAp((a) => ({ ...a, key: "", hasKey: true }));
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

      {m.phone && (
        <div className="space-y-2">
          <div className="font-medium">Twilio (sends the SMS codes)</div>
          <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-xs text-muted-foreground">
              New users who sign up with a phone number get a 6-digit text code. Texts are sent and billed by your own{" "}
              <a className="inline-flex items-center gap-0.5 text-primary underline" href="https://console.twilio.com" target="_blank" rel="noreferrer">
                Twilio account <ExternalLink className="size-3" />
              </a>
              . Find the Account SID and Auth Token on the Twilio console home page.
            </p>
            <Input aria-label="Twilio Account SID" placeholder="AC..." value={tw.sid} onChange={(e) => setTw({ ...tw, sid: e.target.value })} />
            <Input
              aria-label="Twilio Auth Token"
              type="password"
              placeholder={tw.hasToken ? "Saved — leave empty to keep it" : "Auth Token"}
              value={tw.token}
              onChange={(e) => setTw({ ...tw, token: e.target.value })}
            />
            <Input aria-label="Twilio sending number" placeholder="+15551234567 or Messaging Service SID (MG...)" value={tw.from} onChange={(e) => setTw({ ...tw, from: e.target.value })} />
          </div>
        </div>
      )}

      {m.apple && (
        <div className="space-y-2">
          <div className="font-medium">Apple Developer keys</div>
          <div className="space-y-2 rounded-md border border-border p-3">
            <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
              <li>
                In{" "}
                <a className="inline-flex items-center gap-0.5 text-primary underline" href="https://developer.apple.com/account/resources/identifiers/list/serviceId" target="_blank" rel="noreferrer">
                  Apple Developer → Identifiers <ExternalLink className="size-3" />
                </a>
                , create a Services ID with "Sign in with Apple" turned on.
              </li>
              <li>Add pelluxai.com as a domain and paste this link as the Return URL:</li>
            </ol>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{appleRedirect}</code>
              <Button
                size="icon"
                variant="outline"
                aria-label="Copy Apple return link"
                onClick={() => {
                  void navigator.clipboard.writeText(appleRedirect);
                  setCopiedApple(true);
                  setTimeout(() => setCopiedApple(false), 1500);
                }}
              >
                {copiedApple ? <Check className="size-4" /> : <Copy className="size-4" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">3. Under Keys, create a key with "Sign in with Apple", download the .p8 file, then fill in the details below.</p>
            <Input aria-label="Apple Services ID" placeholder="com.myapp.web" value={ap.services} onChange={(e) => setAp({ ...ap, services: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label="Apple Team ID" placeholder="Team ID" value={ap.team} onChange={(e) => setAp({ ...ap, team: e.target.value.toUpperCase() })} />
              <Input aria-label="Apple Key ID" placeholder="Key ID" value={ap.keyId} onChange={(e) => setAp({ ...ap, keyId: e.target.value.toUpperCase() })} />
            </div>
            <textarea
              aria-label="Apple private key"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
              placeholder={ap.hasKey ? "Saved — leave empty to keep it" : "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"}
              value={ap.key}
              onChange={(e) => setAp({ ...ap, key: e.target.value })}
            />
          </div>
        </div>
      )}

      <Button size="sm" onClick={save} disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Save sign-in settings
      </Button>
    </div>
  );
}
