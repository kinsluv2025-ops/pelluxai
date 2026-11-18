import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Database, Loader2, Pencil, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { deleteAppRow, listAppRows, listAppTables, updateAppRow } from "@/lib/app-data-explorer.functions";

const label = (t: string) => (t === "_email_log" ? "Sent emails" : t);

/** Owner-only viewer for the data an app saves on Pellux AI. */
export function AppDataExplorerButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [table, setTable] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<{ id: string; json: string } | null>(null);
  const tables = useQuery({ queryKey: ["app-tables", projectId], queryFn: () => listAppTables({ data: { projectId } }), enabled: open });
  const rows = useQuery({
    queryKey: ["app-rows", projectId, table, page],
    queryFn: () => listAppRows({ data: { projectId, table: table!, page } }),
    enabled: open && !!table,
  });
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["app-rows", projectId] }), qc.invalidateQueries({ queryKey: ["app-tables", projectId] })]);
  const save = useMutation({
    mutationFn: (e: { id: string; json: string }) => updateAppRow({ data: { projectId, rowId: e.id, json: e.json } }),
    onSuccess: async () => { toast.success("Row saved"); setEditing(null); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteAppRow({ data: { projectId, rowId: id } }),
    onSuccess: async () => { toast.success("Row deleted"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not delete."),
  });
  const total = rows.data?.total ?? 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><Database className="h-4 w-4" /> Data</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-hidden">
        <DialogHeader>
          <DialogTitle>App data</DialogTitle>
          <DialogDescription>Everything your app saved on Pellux AI. Only you can see this.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 gap-3 sm:grid-cols-[180px_1fr]">
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {tables.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {tables.data?.length === 0 && <p className="text-sm text-muted-foreground">No data saved yet.</p>}
            {tables.data?.map((t) => (
              <button
                key={t.name}
                onClick={() => { setTable(t.name); setPage(0); setEditing(null); }}
                className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${table === t.name ? "bg-muted font-medium" : ""}`}
              >
                <span className="truncate">{label(t.name)}</span>
                <span className="text-xs text-muted-foreground">{t.count}</span>
              </button>
            ))}
          </div>
          <div className="min-w-0 max-h-[60vh] space-y-2 overflow-y-auto">
            {!table && <p className="text-sm text-muted-foreground">Pick a table to see its rows.</p>}
            {rows.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {rows.data?.rows.map((r) => (
              <div key={r.id} className="rounded-md border border-border p-2">
                {editing && editing.id === r.id ? (
                  <div className="space-y-2">
                    <Textarea className="min-h-40 font-mono text-xs" value={editing?.json ?? ""} onChange={(e) => setEditing({ id: r.id, json: e.target.value })} />
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => editing && save.mutate(editing)} disabled={save.isPending}><Save className="h-3.5 w-3.5" /> Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}><X className="h-3.5 w-3.5" /> Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2">
                    <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs text-muted-foreground">{r.json.slice(0, 1200)}</pre>
                    {table !== "_email_log" && (
                      <Button size="icon" variant="ghost" aria-label="Edit row" onClick={() => setEditing({ id: r.id, json: r.json })}><Pencil className="h-3.5 w-3.5" /></Button>
                    )}
                    <Button size="icon" variant="ghost" aria-label="Delete row" onClick={() => { if (confirm("Delete this row?")) del.mutate(r.id); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                )}
              </div>
            ))}
            {table && total > 50 && (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <Button size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="h-3.5 w-3.5" /></Button>
                <span>{page * 50 + 1}–{Math.min(total, page * 50 + 50)} of {total}</span>
                <Button size="sm" variant="ghost" disabled={(page + 1) * 50 >= total} onClick={() => setPage(page + 1)}><ChevronRight className="h-3.5 w-3.5" /></Button>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
