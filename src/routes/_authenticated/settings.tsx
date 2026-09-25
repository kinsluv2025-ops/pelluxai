import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/app-shell";
import { getProfile, getProviderStatus, getUsage, updateProfile } from "@/lib/app.functions";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/api-keys.functions";
import { DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL, IMAGE_MODELS, TEXT_MODELS } from "@/lib/ai/types";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Click AI" },
      { name: "description", content: "Manage your Click AI profile, defaults, security and usage." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => getProfile() });
  const usage = useQuery({ queryKey: ["usage"], queryFn: () => getUsage({ data: {} }) });
  const providers = useQuery({ queryKey: ["providers"], queryFn: () => getProviderStatus() });

  const [displayName, setDisplayName] = useState("");
  const [textModel, setTextModel] = useState<string>(DEFAULT_TEXT_MODEL);
  const [imageModel, setImageModel] = useState<string>(DEFAULT_IMAGE_MODEL);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    if (!profile.data) return;
    setDisplayName(profile.data.display_name ?? "");
    setTextModel(profile.data.default_text_model ?? DEFAULT_TEXT_MODEL);
    setImageModel(profile.data.default_image_model ?? DEFAULT_IMAGE_MODEL);
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () =>
      updateProfile({
        data: {
          display_name: displayName || null,
          default_text_model: textModel,
          default_image_model: imageModel,
        },
      }),
    onSuccess: async () => {
      toast.success("Settings saved");
      await queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save."),
  });

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      toast.error("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      toast.error("Passwords do not match.");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      toast.error(error.message);
      return;
    }
    setPassword("");
    setConfirm("");
    toast.success("Password updated");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <PageHeader title="Settings" description="Profile, model defaults, security and usage." />

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Profile & defaults</h2>
        <div className="space-y-1.5">
          <Label htmlFor="display-name">Display name</Label>
          <Input id="display-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="text-model">Default text model</Label>
            <select
              id="text-model"
              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
              value={textModel}
              onChange={(e) => setTextModel(e.target.value)}
            >
              {TEXT_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="image-model">Default image model</Label>
            <select
              id="image-model"
              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
              value={imageModel}
              onChange={(e) => setImageModel(e.target.value)}
            >
              {IMAGE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>
          Save settings
        </Button>
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Security</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={changePassword}>
          <div className="space-y-1.5">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-password">Confirm password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline">
              Change password
            </Button>
          </div>
        </form>
      </section>

      <DeveloperKeysPanel />

      <section className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Usage (last 30 days)</h2>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <Stat label="Requests" value={usage.data?.total ?? 0} />
          <Stat label="Input tokens" value={usage.data?.inputTokens ?? 0} />
          <Stat label="Output tokens" value={usage.data?.outputTokens ?? 0} />
        </div>
      </section>

      <section className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">Providers</h2>
        <ul className="space-y-1 text-sm text-muted-foreground">
          {providers.data &&
            Object.entries(providers.data).map(([kind, info]) => (
              <li key={kind} className="flex justify-between">
                <span className="capitalize">{kind}</span>
                <span>{info.configured ? "Configured" : "Not configured"}</span>
              </li>
            ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Provider keys live on the server only and are never shown in the browser.
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value.toLocaleString()}</p>
    </div>
  );
}

/** Personal keys that let your own software call Click AI from outside the app. */
function DeveloperKeysPanel() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);

  const keys = useQuery({ queryKey: ["api-keys"], queryFn: () => listApiKeys() });

  const create = useMutation({
    mutationFn: () => createApiKey({ data: name.trim() ? { name: name.trim() } : {} }),
    onSuccess: async (row) => {
      setFresh(row.key);
      setName("");
      toast.success("API key created — copy it now.");
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not create the key."),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => revokeApiKey({ data: { id } }),
    onSuccess: async () => {
      toast.success("Key revoked");
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not revoke."),
  });

  const endpoint =
    typeof window === "undefined" ? "/api/public/v1/chat" : `${window.location.origin}/api/public/v1/chat`;

  const active = (keys.data ?? []).filter((k) => !k.revoked_at);

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-medium">Developer API keys</h2>
        <p className="text-xs text-muted-foreground">
          Use a key to call Click AI from your own software. Treat it like a password.
        </p>
      </div>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Input
          className="max-w-xs"
          placeholder="Key name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="API key name"
        />
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
          Create API key
        </Button>
      </form>

      {fresh && (
        <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <p className="text-xs font-medium">
            Copy this key now — it is shown only once.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-background px-2 py-1 font-mono text-xs">{fresh}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(fresh);
                toast.success("Copied");
              }}
            >
              <Copy className="size-3.5" /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {active.length === 0 ? (
          <li className="text-xs text-muted-foreground">No keys yet.</li>
        ) : (
          active.map((k) => (
            <li
              key={k.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <div>
                <p className="font-medium">{k.name}</p>
                <p className="text-xs text-muted-foreground">
                  {k.key_prefix}••••{k.last_four} · created{" "}
                  {new Date(k.created_at).toLocaleDateString()} ·{" "}
                  {k.last_used_at ? `last used ${new Date(k.last_used_at).toLocaleString()}` : "never used"}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(k.id)}
              >
                <Trash2 className="size-3.5" /> Revoke
              </Button>
            </li>
          ))
        )}
      </ul>

      <div className="rounded-lg border border-border bg-background p-3">
        <p className="mb-1 text-xs font-medium">How to use it</p>
        <pre className="overflow-auto text-[11px] leading-relaxed text-muted-foreground">
{`curl -X POST ${endpoint} \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{"role":"user","content":"Hello"}]}'`}
        </pre>
      </div>
    </section>
  );
}
