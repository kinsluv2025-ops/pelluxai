import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Plug, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminDeleteConnector, adminListConnectors, adminSaveConnector } from "@/lib/admin.functions";

type ConnectorType = "api_key" | "webhook" | "oauth" | "database" | "other";
const TYPES: { id: ConnectorType; label: string }[] = [
  { id: "api_key", label: "API key" },
  { id: "webhook", label: "Webhook" },
  { id: "oauth", label: "OAuth app" },
  { id: "database", label: "Database" },
  { id: "other", label: "Other" },
];

export function AdminConnectorsPanel() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "connectors"], queryFn: () => adminListConnectors() });
  const [name, setName] = useState("");
  const [type, setType] = useState<ConnectorType>("api_key");
  const [baseUrl, setBaseUrl] = useState("");
  const [secret, setSecret] = useState("");

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["admin", "connectors"] }), qc.invalidateQueries({ queryKey: ["connectors", "available"] })]);
  const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Not permitted.");

  const save = useMutation({
    mutationFn: (input: { id?: string; name: string; type: ConnectorType; baseUrl: string; secret?: string | undefined; enabled: boolean }) => adminSaveConnector({ data: input }),
    onSuccess: async () => {
      toast.success("Connector saved");
      setName(""); setBaseUrl(""); setSecret("");
      await refresh();
    },
    onError: err,
  });
  const remove = useMutation({
    mutationFn: (id: string) => adminDeleteConnector({ data: { id } }),
    onSuccess: async () => { toast.success("Connector removed"); await refresh(); },
    onError: err,
  });

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">Pellux built-in services</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(list.data?.builtIn ?? []).map((b) => (
            <div key={b.id} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm">
              <CheckCircle2 className="size-4 text-primary" />
              <span className="flex-1">{b.name}</span>
              <span className="text-xs text-muted-foreground">Active</span>
            </div>
          ))}
        </div>
      </section>

      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          save.mutate({ name: name.trim(), type, baseUrl: baseUrl.trim(), secret: secret || undefined, enabled: true });
        }}
      >
        <h2 className="text-sm font-semibold sm:col-span-2">Add a connector</h2>
        <Input placeholder="Name (e.g. Slack, Resend, Airtable)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Connector name" />
        <select
          aria-label="Connector type"
          className="rounded-md border border-input bg-background px-2 py-2 text-sm"
          value={type}
          onChange={(e) => setType(e.target.value as ConnectorType)}
        >
          {TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <Input placeholder="https://api.example.com (optional)" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} aria-label="Base URL" />
        <Input type="password" placeholder="API key or secret (stored privately)" value={secret} onChange={(e) => setSecret(e.target.value)} aria-label="Secret" autoComplete="off" />
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={save.isPending || !name.trim()}>
            <Plug className="mr-1 size-4" /> Add connector
          </Button>
        </div>
      </form>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Your connectors</h2>
        {list.data?.connectors.length === 0 && <p className="text-sm text-muted-foreground">No connectors yet.</p>}
        {(list.data?.connectors ?? []).map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{c.name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {TYPES.find((t) => t.id === c.type)?.label} {c.baseUrl && `· ${c.baseUrl}`} {c.keyHint && `· ${c.keyHint}`}
              </p>
            </div>
            <label className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={c.enabled}
                onChange={(e) => save.mutate({ id: c.id, name: c.name, type: c.type as ConnectorType, baseUrl: c.baseUrl, enabled: e.target.checked })}
              />
              Enabled
            </label>
            <Button size="sm" variant="outline" aria-label={`Remove ${c.name}`} onClick={() => remove.mutate(c.id)}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        ))}
      </section>
    </div>
  );
}
