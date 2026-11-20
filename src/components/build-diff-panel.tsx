import { useMemo, useState } from "react";
import { ChevronDown, FileDiff } from "lucide-react";
import { collapseDiff, lineDiff } from "@/lib/line-diff";
import { cn } from "@/lib/utils";

export type DiffFile = { path: string; before: string; after: string; type: string };

function FileBlock({ f, open, onToggle }: { f: DiffFile; open: boolean; onToggle: () => void }) {
  const lines = useMemo(() => (open ? collapseDiff(lineDiff(f.before, f.after)) : []), [f, open]);
  const stats = useMemo(() => {
    const d = lineDiff(f.before, f.after);
    return { add: d.filter((l) => l.kind === "add").length, del: d.filter((l) => l.kind === "del").length };
  }, [f]);
  return (
    <div className="border-t border-border first:border-t-0">
      <button onClick={onToggle} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted/50">
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", !open && "-rotate-90")} />
        <span className="min-w-0 flex-1 truncate font-mono">{f.path}</span>
        <span className="font-mono text-primary">+{stats.add}</span>
        <span className="font-mono text-destructive">−{stats.del}</span>
      </button>
      {open && (
        <pre className="max-h-80 overflow-auto bg-muted/30 py-1 font-mono text-[11px] leading-5">
          {lines.map((l, k) =>
            l === null ? (
              <div key={k} className="px-3 text-muted-foreground">⋯</div>
            ) : (
              <div key={k} className={cn("whitespace-pre px-3", l.kind === "add" && "bg-primary/15 text-foreground", l.kind === "del" && "bg-destructive/15 text-muted-foreground line-through decoration-destructive/40")}>
                {l.kind === "add" ? "+ " : l.kind === "del" ? "− " : "  "}{l.text}
              </div>
            ),
          )}
        </pre>
      )}
    </div>
  );
}

export type BuildOption = { id: string; label: string };

export function BuildDiffPanel({
  files, builds = [], selectedId, onSelect, loading,
}: { files: DiffFile[]; builds?: BuildOption[]; selectedId?: string | null; onSelect?: (id: string) => void; loading?: boolean }) {
  const [expanded, setExpanded] = useState(() => {
    try { return localStorage.getItem("pellux-diff-expanded") === "1"; } catch { return false; }
  });
  const [openPath, setOpenPath] = useState<string | null>(null);
  const toggle = () => setExpanded((v) => { try { localStorage.setItem("pellux-diff-expanded", v ? "0" : "1"); } catch {} return !v; });
  if (!files.length && !builds.length) return null;
  const isLatest = !selectedId || selectedId === builds[0]?.id;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 bg-muted/40 px-3 py-2 text-xs font-medium">
        <button onClick={toggle} aria-expanded={expanded} aria-label={expanded ? "Collapse changes" : "Expand changes"} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", !expanded && "-rotate-90")} />
          <FileDiff className="size-3.5 shrink-0" />
          <span className="truncate">{isLatest ? "Changes in last build" : "Changes in earlier build"} · {loading ? "…" : `${files.length} file${files.length === 1 ? "" : "s"}`}</span>
        </button>
        {builds.length > 1 && onSelect && (
          <select aria-label="Past builds" value={selectedId ?? builds[0]?.id ?? ""} onChange={(e) => { onSelect(e.target.value); setExpanded(true); setOpenPath(null); }}
            className="h-7 max-w-[45%] truncate rounded-md border border-input bg-background px-1.5 text-xs">
            {builds.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
        )}
      </div>
      {expanded && (files.length ? files.map((f) => (
        <FileBlock key={f.path} f={f} open={openPath === f.path} onToggle={() => setOpenPath((p) => (p === f.path ? null : f.path))} />
      )) : <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{loading ? "Loading changes…" : "No file changes in this build."}</p>)}
    </div>
  );
}
