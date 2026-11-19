import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminProviderKeys, adminSetProviderKey, adminSetBuilderControls, adminSetBuilderFallback, adminLiveKey } from "@/lib/admin.functions";

const BUILDER_KEYS = [
  { kind: "openai", label: "OpenAI API key" },
  { kind: "gemini", label: "Google Gemini API key" },
  { kind: "grok", label: "xAI Grok API key" },
  { kind: "anthropic", label: "Anthropic API key" },
  { kind: "lovable", label: "Lovable AI API key" },
] as const;

/** Platform keys used for project building. Values are write-only; only a masked preview is shown. */
export function AdminBuilderKeys() {
  const qc = useQueryClient();
  const keys = useQuery({ queryKey: ["admin", "provider-keys"], queryFn: () => adminProviderKeys() });
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["admin", "provider-keys"] });
    await qc.invalidateQueries({ queryKey: ["admin", "builder-status"] });
    await qc.invalidateQueries({ queryKey: ["admin", "project-keys"] });
  };
  const save = useMutation({
    mutationFn: (i: { kind: string; apiKey?: string; clear?: boolean }) => adminSetProviderKey({ data: i }),
    onSuccess: async (_r, i) => { toast.success(i.clear ? "Key cleared" : "Key saved"); setEditing(null); setValue(""); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });
  const reset = useMutation({
    mutationFn: async () => {
      for (const k of BUILDER_KEYS) await adminSetProviderKey({ data: { kind: k.kind, clear: true } });
      await adminSetBuilderControls({ data: { enabled: true, providers: { openai: true, gemini: true, grok: true, lovable: true } } });
      await adminSetBuilderFallback({ data: { enabled: true } });
    },
    onSuccess: async () => { toast.success("Builder keys and settings reset"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not reset."),
  });
  const statusOf = (kind: string) => (keys.data ?? []).find((k) => k.kind === kind);

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Builder API keys</h3>
          <p className="text-xs text-muted-foreground">Keys used for building projects. Add, edit or clear each one.</p>
        </div>
        <Button size="sm" variant="destructive" disabled={reset.isPending} onClick={() => {
          if (confirm("Clear all builder keys and restore default builder settings?")) reset.mutate();
        }}>{reset.isPending ? "Resetting…" : "Reset all"}</Button>
      </div>
      {keys.isError && <p className="text-sm text-destructive">Could not load keys.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {BUILDER_KEYS.map((k) => {
          const s = statusOf(k.kind);
          const isEditing = editing === k.kind;
          return (
            <div key={k.kind} className="rounded-lg border border-border p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{k.label}</span>
                <span className={`text-xs ${s?.configured ? "text-primary" : "text-muted-foreground"}`}>
                  {s?.configured ? (s.preview ?? (s.source === "env" ? "From server" : "Configured")) : "Not set"}
                </span>
              </div>
              {isEditing ? (
                <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ kind: k.kind, apiKey: value.trim() }); }}>
                  <Input type="password" autoComplete="off" placeholder="Paste key" value={value} onChange={(e) => setValue(e.target.value)} />
                  <Button size="sm" type="submit" disabled={save.isPending || value.trim().length < 8}>Save</Button>
                  <Button size="sm" type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                </form>
              ) : (
                <div className="mt-2 flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => { setEditing(k.kind); setValue(""); }}>{s?.source === "admin" ? "Edit" : "Add"}</Button>
                  {s?.source === "admin" && (
                    <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ kind: k.kind, clear: true })}>Clear</Button>
                  )}
                  {s?.configured && k.kind !== "lovable" && <LiveKeyButton kind={k.kind as "grok" | "openai" | "gemini" | "anthropic"} />}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function LiveKeyButton({ kind }: { kind: "grok" | "openai" | "gemini" | "anthropic" }) {
  const [result, setResult] = useState<string | null>(null);
  const live = useMutation({
    mutationFn: () => adminLiveKey({ data: { kind } }),
    onSuccess: (r) => {
      const label = r.ok ? `Live · ${r.ms} ms` : r.status === 429 ? "Out of quota" : r.status === 401 || r.status === 403 ? "Key rejected" : "Not live";
      setResult(label);
      if (r.ok) toast.success(label); else toast.error(label);
    },
    onError: () => { setResult("Not live"); toast.error("Test failed"); },
  });
  return (
    <span className="ml-auto flex items-center gap-1">
      <span className="text-xs text-primary">Active</span>
      <Button size="sm" variant="secondary" disabled={live.isPending} onClick={() => live.mutate()}>
        {live.isPending ? "Testing…" : result ?? "Live"}
      </Button>
    </span>
  );
}
