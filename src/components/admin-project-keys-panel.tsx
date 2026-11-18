import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  adminListProjectKeys,
  adminSetBuilderFallback,
  adminSetProjectKey,
  adminTestProjectKey,
  adminLivePlatformAi,
  adminBuilderStatus,
  adminSetBuilderControls,
} from "@/lib/admin.functions";
import type { BuilderControls, PrimaryBuilder } from "@/lib/builder-controls";
import { AdminBuilderKeys } from "@/components/admin-builder-keys";
import { AdminCustomProviders } from "@/components/admin-custom-providers";

const PROVIDERS = [
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "grok", label: "Grok" },
  { id: "lovable", label: "Lovable" },
] as const;
type Provider = (typeof PROVIDERS)[number]["id"];
type Row = { projectId: string; name: string; ownerEmail: string | null; keys: Record<Provider, string | null> };

const HEALTH: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "text-primary" },
  invalid: { label: "Invalid", cls: "text-destructive" },
  quota: { label: "Quota exceeded", cls: "text-destructive" },
  unreachable: { label: "Unreachable", cls: "text-muted-foreground" },
  unset: { label: "Unset", cls: "text-muted-foreground" },
};

export function AdminProjectKeysPanel() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [health, setHealth] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<{ projectId: string; provider: Provider } | null>(null);
  const [value, setValue] = useState("");

  const list = useQuery({ queryKey: ["admin", "project-keys"], queryFn: () => adminListProjectKeys() });
  const agent = useQuery({ queryKey: ["admin", "builder-status"], queryFn: () => adminBuilderStatus(), refetchInterval: 20_000 });
  const controls = useMutation({
    mutationFn: (data: BuilderControls) => adminSetBuilderControls({ data }),
    onSuccess: async () => { toast.success("Project AI settings saved"); await qc.invalidateQueries({ queryKey: ["admin", "builder-status"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save project AI settings."),
  });
  const live = useMutation({
    mutationFn: () => adminLivePlatformAi(),
    onSuccess: (r) => r.ok ? toast.success(`Platform AI is live · replied in ${r.ms} ms`) : toast.error("Platform AI did not reply. Check your keys or credits."),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Live test failed."),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "project-keys"] });

  const fallback = useMutation({
    mutationFn: (enabled: boolean) => adminSetBuilderFallback({ data: { enabled } }),
    onSuccess: () => { toast.success("Builder setting saved"); void refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });
  const test = useMutation({
    mutationFn: (i: { projectId: string; provider: Provider }) => adminTestProjectKey({ data: i }),
    onSuccess: (r, i) => setHealth((h) => ({ ...h, [`${i.projectId}:${i.provider}`]: r.health })),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Test failed."),
  });
  const save = useMutation({
    mutationFn: (i: { projectId: string; provider: Provider; apiKey: string | null }) => adminSetProjectKey({ data: i }),
    onSuccess: (_r, i) => {
      toast.success(i.apiKey ? "Key saved" : "Key cleared");
      setEditing(null);
      setValue("");
      setHealth((h) => { const n = { ...h }; delete n[`${i.projectId}:${i.provider}`]; return n; });
      void refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });

  const rows = ((list.data?.projects ?? []) as Row[]).filter((p: Row) =>
    `${p.name} ${p.ownerEmail ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h2 className="text-lg font-semibold">Project AI Agent</h2>
          <p className="text-sm text-muted-foreground">{agent.data ? (agent.data.controls.enabled ? "On · accepting new project builds" : "Off · new project builds paused") : "Checking agent settings…"}</p>
        </div>
        <Switch aria-label="Project AI agent" checked={agent.data?.controls.enabled ?? false} disabled={!agent.data || controls.isPending} onCheckedChange={(enabled) => {
          if (agent.data) controls.mutate({ ...agent.data.controls, enabled });
        }} />
      </div>
      {agent.isError && <p role="alert" className="text-sm text-destructive">Could not load project AI settings. <Button variant="ghost" size="sm" onClick={() => void agent.refetch()}>Retry</Button></p>}
      <dl className="grid gap-4 border-b border-border pb-4 sm:grid-cols-3">
        <div><dt className="text-xs text-muted-foreground">Platform AI</dt><dd className="flex items-center gap-2 text-sm font-medium">{agent.data ? (agent.data.gatewayConfigured ? "Active" : "Not configured") : "Checking…"}<Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={live.isPending} onClick={() => live.mutate()}>{live.isPending ? "Testing…" : live.data ? (live.data.ok ? `Live · ${live.data.ms} ms` : "Not live") : "Live"}</Button></dd></div>
        <div><dt className="text-xs text-muted-foreground">E2B execution</dt><dd className="text-sm font-medium">{agent.data ? (agent.data.sandboxConfigured ? "Active" : "Key required") : "Checking…"}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Latest AI result</dt><dd className="text-sm font-medium">{agent.data?.activity[0] ? new Date(agent.data.activity[0].created_at).toLocaleString() : "No recorded results"}</dd></div>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
        <div>
          <p className="text-sm font-medium">First AI for builds</p>
          <p className="text-xs text-muted-foreground">Answers every build first. The others stay as backups.</p>
        </div>
        <select aria-label="First AI for builds" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={agent.data?.controls.primary ?? "grok"} disabled={!agent.data || controls.isPending} onChange={(e) => {
          if (agent.data) controls.mutate({ ...agent.data.controls, primary: e.target.value as PrimaryBuilder });
        }}>
          <option value="grok">xAI Grok</option>
          <option value="openai">OpenAI</option>
          <option value="gemini">Google Gemini</option>
          <option value="platform">Platform AI</option>
        </select>
      </div>
      <AdminBuilderKeys />
      <AdminCustomProviders />
      <div className="grid gap-3 sm:grid-cols-2">
        {PROVIDERS.map((provider) => <div key={provider.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <span className="text-sm font-medium">{provider.label} project keys</span>
          <Switch aria-label={`${provider.label} project coding keys`} checked={agent.data?.controls.providers[provider.id] ?? false} disabled={!agent.data || controls.isPending} onCheckedChange={(enabled) => {
            if (agent.data) controls.mutate({ ...agent.data.controls, providers: { ...agent.data.controls.providers, [provider.id]: enabled } });
          }} />
        </div>)}
      </div>
      <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-card p-4">
        <div>
          <p className="text-sm font-semibold">Use platform keys for project builds</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Builds try enabled project keys first (OpenAI → Gemini → Grok → Lovable). When none works, your
            platform keys from Providers take over. Turn off to require projects to bring their own key.
          </p>
        </div>
        <Switch
          aria-label="Use platform keys for project builds"
          checked={list.data?.fallback ?? true}
          disabled={!list.data || fallback.isPending}
          onCheckedChange={(v) => fallback.mutate(v)}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Saved project keys ({list.data?.projects.length ?? 0})</h2>
        <Input className="max-w-xs" placeholder="Search project or owner" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {list.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {list.isError && <p className="text-sm text-destructive">Could not load project keys.</p>}
      {list.data && rows.length === 0 && (
        <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">No projects have saved their own keys yet.</p>
      )}

      <div className="space-y-3">
        {rows.map((p: Row) => (
          <div key={p.projectId} className="rounded-xl border border-border bg-card p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">{p.name}</p>
              <p className="text-xs text-muted-foreground">{p.ownerEmail ?? "Unknown owner"}</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {PROVIDERS.map((prov) => {
                const masked = p.keys[prov.id];
                const h = health[`${p.projectId}:${prov.id}`] ?? (masked ? undefined : "unset");
                const isEditing = editing?.projectId === p.projectId && editing?.provider === prov.id;
                return (
                  <div key={prov.id} className="rounded-lg border border-border p-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        {prov.label} <span className="text-xs text-muted-foreground">{masked ? "Configured" : "Not configured"}</span>
                      </span>
                      {h && <span className={`text-xs ${HEALTH[h]?.cls ?? ""}`}>{HEALTH[h]?.label ?? h}</span>}
                    </div>
                    {isEditing ? (
                      <form
                        className="mt-2 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          save.mutate({ projectId: p.projectId, provider: prov.id, apiKey: value.trim() });
                        }}
                      >
                        <Input type="password" autoComplete="off" placeholder="New key" value={value} onChange={(e) => setValue(e.target.value)} />
                        <Button size="sm" type="submit" disabled={save.isPending || value.trim().length < 20}>Save</Button>
                        <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </form>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {masked && (
                          <Button size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate({ projectId: p.projectId, provider: prov.id })}>
                            Test
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => { setEditing({ projectId: p.projectId, provider: prov.id }); setValue(""); }}>
                          {masked ? "Replace" : "Add"}
                        </Button>
                        {masked && (
                          <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ projectId: p.projectId, provider: prov.id, apiKey: null })}>
                            Clear
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-border pt-4">
        <h3 className="mb-3 text-sm font-semibold">Recent project AI results</h3>
        <ul className="space-y-2">
          {(agent.data?.activity ?? []).map((a, i) => <li key={`${a.created_at}:${i}`} className="flex flex-wrap justify-between gap-2 text-xs">
            <span>{a.operation === "project-generate" ? "App generated" : "Changes prepared"} · {a.provider}</span>
            <time className="text-muted-foreground">{new Date(a.created_at).toLocaleString()}</time>
          </li>)}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">Saved keys stay private. Provider tests check key access; only a completed project build confirms generation.</p>
    </section>
  );
}
