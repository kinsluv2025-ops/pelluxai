import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminListCustomProviders, adminSetCustomProvider } from "@/lib/admin.functions";

type Form = { slug: string; endpoint: string; model: string; apiKey: string; existing: boolean };
const EMPTY: Form = { slug: "", endpoint: "", model: "", apiKey: "", existing: false };

/** Admin-added AI platforms / gateways (OpenAI-compatible) used as extra build backups. */
export function AdminCustomProviders() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "custom-providers"], queryFn: () => adminListCustomProviders() });
  const [form, setForm] = useState<Form | null>(null);
  const save = useMutation({
    mutationFn: (i: { slug: string; endpoint?: string; model?: string; apiKey?: string; clear?: boolean }) => adminSetCustomProvider({ data: i }),
    onSuccess: async (_r, i) => { toast.success(i.clear ? "Platform removed" : "Platform saved"); setForm(null); await qc.invalidateQueries({ queryKey: ["admin", "custom-providers"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Custom platforms & gateways</h3>
          <p className="text-xs text-muted-foreground">Add any OpenAI-compatible platform (OpenRouter, DeepSeek, Together, your own gateway…). Used as extra backups for project builds.</p>
        </div>
        {!form && <Button size="sm" onClick={() => setForm(EMPTY)}>+ Add custom key</Button>}
      </div>
      {form && (
        <form className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ slug: form.slug, endpoint: form.endpoint.trim(), model: form.model.trim(), ...(form.apiKey.trim() ? { apiKey: form.apiKey.trim() } : {}) });
        }}>
          <Input placeholder="Name, e.g. openrouter" value={form.slug} disabled={form.existing} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
          <Input placeholder="Gateway address, e.g. https://openrouter.ai/api/v1" value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} />
          <Input placeholder="Model, e.g. deepseek/deepseek-chat" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          <Input type="password" autoComplete="off" placeholder={form.existing ? "New key (leave empty to keep)" : "API key"} value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} />
          <div className="flex gap-2 sm:col-span-2">
            <Button size="sm" type="submit" disabled={save.isPending || !form.slug || !form.endpoint || !form.model || (!form.existing && form.apiKey.trim().length < 8)}>Save</Button>
            <Button size="sm" type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
          </div>
        </form>
      )}
      {list.isError && <p className="text-sm text-destructive">Could not load custom platforms.</p>}
      {list.data?.length === 0 && !form && <p className="text-xs text-muted-foreground">No custom platforms yet.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {(list.data ?? []).map((c) => (
          <div key={c.slug} className="rounded-lg border border-border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{c.slug}</span>
              <span className="text-xs text-primary">{c.preview}</span>
            </div>
            <p className="mt-1 break-all text-xs text-muted-foreground">{c.endpoint} · {c.model}</p>
            <div className="mt-2 flex gap-1">
              <Button size="sm" variant="outline" onClick={() => setForm({ slug: c.slug, endpoint: c.endpoint.replace(/\/chat\/completions$/, ""), model: c.model, apiKey: "", existing: true })}>Edit</Button>
              <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => { if (confirm(`Remove ${c.slug}?`)) save.mutate({ slug: c.slug, clear: true }); }}>Remove</Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
