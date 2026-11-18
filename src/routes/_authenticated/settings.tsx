import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Shield } from "lucide-react";
import { getMyAdminRoles } from "@/lib/admin.functions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/app-shell";
import { getProfile, getProviderStatus, getUsage, updateProfile } from "@/lib/app.functions";
import { DeveloperKeysPanel } from "@/components/developer-keys";
import { NotificationSettings } from "@/components/notification-settings";
import { DEFAULT_IMAGE_MODEL, DEFAULT_TEXT_MODEL, IMAGE_MODELS, TEXT_MODELS } from "@/lib/ai/types";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Pellux AI" },
      { name: "description", content: "Manage your Pellux AI profile, defaults, security and usage." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["profile"], queryFn: () => getProfile() });
  const usage = useQuery({ queryKey: ["usage"], queryFn: () => getUsage({ data: {} }) });
  const adminRoles = useQuery({ queryKey: ["admin-roles"], queryFn: () => getMyAdminRoles(), staleTime: 60_000 });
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
      {(adminRoles.data?.roles.length ?? 0) > 0 && (
        <Link to="/admin" className="flex items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 p-4 text-sm font-medium hover:bg-primary/10">
          <Shield className="size-4 text-primary" /> Open Admin panel
        </Link>
      )}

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

      <NotificationSettings />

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

