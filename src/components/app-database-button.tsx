import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HardDrive, Loader2, Play, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { AppDbAccessRules, AppDbJobs } from "@/components/app-db-extras";
import { applyAppMigration, createAppDatabase, getAppDatabase, runAppSql } from "@/lib/app-database.functions";

type Col = { name: string; type: string; nullable: boolean; default: string | null };
type Tbl = { table: string; columns: Col[] | null };

const SAMPLE = "CREATE TABLE notes (\n  id bigint generated always as identity primary key,\n  title text not null,\n  created_at timestamptz default now()\n);";

/** Owner-only manager for the project's own isolated database. */
export function AppDatabaseButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [sql, setSql] = useState("SELECT now();");
  const [result, setResult] = useState<{ rows: Record<string, unknown>[]; rowCount: number; ms: number } | { error: string } | null>(null);
  const [migName, setMigName] = useState("");
  const [migSql, setMigSql] = useState(SAMPLE);
  const info = useQuery({ queryKey: ["app-db", projectId], queryFn: () => getAppDatabase({ data: { projectId } }), enabled: open });
  const refresh = () => qc.invalidateQueries({ queryKey: ["app-db", projectId] });
  const create = useMutation({
    mutationFn: () => createAppDatabase({ data: { projectId } }),
    onSuccess: async () => { toast.success("Database ready"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not create."),
  });
  const run = useMutation({
    mutationFn: () => runAppSql({ data: { projectId, sql } }),
    onSuccess: async (r) => {
      setResult(r.ok ? { rows: JSON.parse(r.json), rowCount: r.rowCount, ms: r.ms } : { error: r.error });
      if (r.ok) await refresh();
    },
  });
  const migrate = useMutation({
    mutationFn: () => applyAppMigration({ data: { projectId, name: migName || "change", sql: migSql } }),
    onSuccess: async (r) => { toast.success(`Change #${r.version} applied`); setMigName(""); await refresh(); },
    onError: async (e) => { toast.error(e instanceof Error ? e.message : "Failed"); await refresh(); },
  });
  const tables: Tbl[] = info.data?.active ? JSON.parse(info.data.tables) : [];
  const rows = result && "rows" in result ? result.rows : [];
  const cols = rows[0] ? Object.keys(rows[0]) : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><HardDrive className="h-4 w-4" /> Database</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>App database</DialogTitle>
          <DialogDescription>This app's own private database. Only you can manage it.</DialogDescription>
        </DialogHeader>
        {info.isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
        {info.data && !info.data.active && (
          <div className="space-y-3 rounded-lg border border-border p-6 text-center">
            <p className="text-sm text-muted-foreground">Give this app its own database with real tables, a query editor and change history.</p>
            <Button onClick={() => create.mutate()} disabled={create.isPending}>
              {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create database
            </Button>
          </div>
        )}
        {info.data?.active && (
          <Tabs defaultValue="sql">
            <TabsList className="flex h-auto flex-wrap">
              <TabsTrigger value="sql">SQL editor</TabsTrigger>
              <TabsTrigger value="tables">Tables ({tables.length})</TabsTrigger>
              <TabsTrigger value="migrations">Migrations ({info.data.migrations.length})</TabsTrigger>
              <TabsTrigger value="access">Access</TabsTrigger>
              <TabsTrigger value="jobs">Jobs</TabsTrigger>
            </TabsList>
            <TabsContent value="access"><AppDbAccessRules projectId={projectId} tables={tables.map((t) => t.table)} /></TabsContent>
            <TabsContent value="jobs"><AppDbJobs projectId={projectId} /></TabsContent>
            <TabsContent value="sql" className="space-y-2">
              <Textarea className="min-h-40 font-mono text-xs" value={sql} onChange={(e) => setSql(e.target.value)}
                onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") run.mutate(); }} />
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={() => run.mutate()} disabled={run.isPending}>
                  {run.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Run
                </Button>
                {result && "rows" in result && <span className="text-xs text-muted-foreground">{result.rowCount} rows · {result.ms} ms</span>}
              </div>
              {result && "error" in result && <p className="rounded-md bg-destructive/10 p-2 font-mono text-xs text-destructive">{result.error}</p>}
              {cols.length > 0 && (
                <div className="max-h-80 overflow-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted"><tr>{cols.map((c) => <th key={c} className="px-2 py-1 text-left font-medium">{c}</th>)}</tr></thead>
                    <tbody>{rows.slice(0, 500).map((r, i) => (
                      <tr key={i} className="border-t border-border">{cols.map((c) => (
                        <td key={c} className="max-w-xs truncate px-2 py-1 font-mono">{r[c] === null ? "NULL" : typeof r[c] === "object" ? JSON.stringify(r[c]) : String(r[c])}</td>
                      ))}</tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </TabsContent>
            <TabsContent value="tables" className="space-y-3">
              {tables.length === 0 && <p className="text-sm text-muted-foreground">No tables yet. Create one in Migrations or the SQL editor.</p>}
              {tables.map((t) => (
                <div key={t.table} className="rounded-md border border-border p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-sm font-medium">{t.table}</span>
                    <Button size="sm" variant="ghost" onClick={() => { setSql(`SELECT * FROM ${t.table} LIMIT 100;`); toast("Query ready in SQL editor"); }}>Browse rows</Button>
                  </div>
                  <div className="grid gap-1 text-xs">
                    {(t.columns ?? []).map((c) => (
                      <div key={c.name} className="flex gap-3 font-mono">
                        <span className="min-w-32">{c.name}</span>
                        <span className="text-muted-foreground">{c.type}{c.nullable ? "" : " not null"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </TabsContent>
            <TabsContent value="migrations" className="space-y-3">
              <div className="space-y-2 rounded-md border border-border p-3">
                <Input placeholder="Change name, e.g. add notes table" value={migName} onChange={(e) => setMigName(e.target.value)} />
                <Textarea className="min-h-32 font-mono text-xs" value={migSql} onChange={(e) => setMigSql(e.target.value)} />
                <Button size="sm" onClick={() => migrate.mutate()} disabled={migrate.isPending}>
                  {migrate.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Apply migration
                </Button>
              </div>
              {info.data.migrations.map((m) => (
                <details key={m.version} className="rounded-md border border-border p-2 text-sm">
                  <summary className="cursor-pointer">
                    <span className="font-mono">#{String(m.version).padStart(4, "0")}</span> {m.name}{" "}
                    <span className={m.status === "applied" ? "text-primary" : "text-destructive"}>· {m.status}</span>{" "}
                    <span className="text-xs text-muted-foreground">{new Date(m.applied_at).toLocaleString()}</span>
                  </summary>
                  {m.error && <p className="mt-1 text-xs text-destructive">{m.error}</p>}
                  <pre className="mt-2 overflow-x-auto font-mono text-xs text-muted-foreground">{m.sql}</pre>
                </details>
              ))}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
