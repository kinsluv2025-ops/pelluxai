import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pause, Play, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { listAppDbExtras, saveAppJob, setAppDbRule, updateAppJob } from "@/lib/app-database.functions";

const RULES = [
  { id: "public", label: "Everyone" },
  { id: "members", label: "Signed-in members" },
  { id: "owner", label: "Only their own rows" },
  { id: "admin", label: "Only app admin" },
] as const;

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Failed");

function useExtras(projectId: string) {
  return useQuery({ queryKey: ["app-db-extras", projectId], queryFn: () => listAppDbExtras({ data: { projectId } }) });
}

/** Per-table visitor access for the app's own database. */
export function AppDbAccessRules({ projectId, tables }: { projectId: string; tables: string[] }) {
  const qc = useQueryClient();
  const extras = useExtras(projectId);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (v: { table: string; read: string; write: string; writableColumns?: string[] }) => setAppDbRule({ data: { projectId, ...v } }),
    onSuccess: async () => { toast.success("Rule saved"); await qc.invalidateQueries({ queryKey: ["app-db-extras", projectId] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const ruleOf = (t: string) => extras.data?.rules.find((r) => r.table_name === t);
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Choose who your app's visitors can read and change each table for. Tables start closed. "Only their own rows" uses an <code>owner_id</code> text column, filled in automatically.
      </p>
      {tables.length === 0 && <p className="text-sm text-muted-foreground">Create a table first.</p>}
      {tables.map((t) => {
        const r = ruleOf(t);
        const pick = (field: "read" | "write", value: string) =>
          save.mutate({ table: t, read: field === "read" ? value : r?.read_rule ?? "admin", write: field === "write" ? value : r?.write_rule ?? "admin" });
        return (
          <div key={t} className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <span className="font-mono text-sm">{t}</span>
            {(["read", "write"] as const).map((f) => (
              <label key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
                {f === "read" ? "Read" : "Write"}
                <select className="rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground"
                  value={(f === "read" ? r?.read_rule : r?.write_rule) ?? "admin"} onChange={(e) => pick(f, e.target.value)}>
                  {RULES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
            ))}
            <form className="flex flex-wrap items-end gap-2 sm:col-span-3" onSubmit={(e) => {
              e.preventDefault();
              save.mutate({ table: t, read: r?.read_rule ?? "admin", write: r?.write_rule ?? "admin", writableColumns: (fieldDrafts[t] ?? r?.writable_columns.join(", ") ?? "").split(",").map((s) => s.trim()).filter(Boolean) });
            }}>
              <label className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
                Editable fields
                <Input aria-label={`Editable fields for ${t}`} placeholder="title, content" value={fieldDrafts[t] ?? r?.writable_columns.join(", ") ?? ""} onChange={(e) => setFieldDrafts((v) => ({ ...v, [t]: e.target.value }))} />
              </label>
              <Button type="submit" size="sm" disabled={save.isPending || extras.isLoading}>Save fields</Button>
            </form>
          </div>
        );
      })}
      <details className="rounded-md border border-border p-3 text-xs">
        <summary className="cursor-pointer font-medium">Use it from your app</summary>
        <pre className="mt-2 overflow-x-auto font-mono text-muted-foreground">{`<script src="https://pelluxai.com/pellux-auth.js" data-project="${projectId}"></script>

const notes = PelluxAuth.db.from("notes");
await notes.select({ where: { done: false }, order: "created_at", ascending: false, limit: 50 });
await notes.insert({ title: "Hello" });
await notes.update({ id: 1 }, { title: "Edited" });
await notes.delete({ id: 1 });`}</pre>
      </details>
    </div>
  );
}

/** Scheduled jobs that run SQL in the app database or call a web address. */
export function AppDbJobs({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const extras = useExtras(projectId);
  const [name, setName] = useState("");
  const [every, setEvery] = useState(60);
  const [kind, setKind] = useState<"sql" | "http">("sql");
  const [target, setTarget] = useState("DELETE FROM notes WHERE created_at < now() - interval '30 days';");
  const refresh = () => qc.invalidateQueries({ queryKey: ["app-db-extras", projectId] });
  const add = useMutation({
    mutationFn: () => saveAppJob({ data: { projectId, name: name || "job", everyMinutes: every, kind, target } }),
    onSuccess: async () => { toast.success("Job scheduled"); setName(""); await refresh(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const act = useMutation({
    mutationFn: (v: { jobId: string; action: "pause" | "resume" | "delete" | "run" }) => updateAppJob({ data: { projectId, ...v } }),
    onSuccess: async (_r, v) => { if (v.action === "run") toast("Runs within a minute"); await refresh(); },
  });
  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-md border border-border p-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Input placeholder="Job name, e.g. clean old notes" value={name} onChange={(e) => setName(e.target.value)} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">Every
            <Input type="number" min={1} max={10080} className="w-20" value={every} onChange={(e) => setEvery(Number(e.target.value) || 1)} /> min
          </label>
          <select className="rounded-md border border-input bg-background px-2 text-sm" value={kind}
            onChange={(e) => { const k = e.target.value as "sql" | "http"; setKind(k); setTarget(k === "http" ? `https://pelluxai.com/api/public/project-fn/${projectId}/bot-control` : ""); }}>
            <option value="sql">Run SQL</option>
            <option value="http">Check app function health</option>
          </select>
        </div>
        {kind === "sql"
          ? <Textarea className="min-h-20 font-mono text-xs" value={target} onChange={(e) => setTarget(e.target.value)} />
          : <>
              <Input aria-label="Function health address" placeholder={`https://pelluxai.com/api/public/project-fn/${projectId}/bot-control`} value={target} onChange={(e) => setTarget(e.target.value)} />
              <p className="text-xs text-muted-foreground">Checks that this function responds. It does not run signed-in actions or call outside web addresses.</p>
            </>}
        <Button size="sm" onClick={() => add.mutate()} disabled={add.isPending}>
          {add.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Schedule job
        </Button>
      </div>
      {extras.data?.jobs.length === 0 && <p className="text-sm text-muted-foreground">No scheduled jobs yet.</p>}
      {extras.data?.jobs.map((j) => (
        <div key={j.id} className="space-y-1 rounded-md border border-border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{j.name}</span>
            <span className="text-xs text-muted-foreground">every {j.every_minutes} min · {j.kind === "sql" ? "SQL" : "web call"}{j.active ? "" : " · paused"}</span>
            <div className="ml-auto flex gap-1">
              <Button size="icon" variant="ghost" title="Run now" onClick={() => act.mutate({ jobId: j.id, action: "run" })}><Zap className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" title={j.active ? "Pause" : "Resume"} onClick={() => act.mutate({ jobId: j.id, action: j.active ? "pause" : "resume" })}>
                {j.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </Button>
              <Button size="icon" variant="ghost" title="Delete" onClick={() => act.mutate({ jobId: j.id, action: "delete" })}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
          <code className="block truncate text-xs text-muted-foreground">{j.target}</code>
          <p className="text-xs text-muted-foreground">
            {j.last_run_at ? <>Last run {new Date(j.last_run_at).toLocaleString()} · <span className={j.last_status === "ok" ? "text-primary" : "text-destructive"}>{j.last_output}</span></> : "Not run yet"}
            {j.active && <> · next {new Date(j.next_run_at).toLocaleTimeString()}</>}
          </p>
        </div>
      ))}
    </div>
  );
}
