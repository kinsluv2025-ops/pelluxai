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

export function BuildDiffPanel({ files }: { files: DiffFile[] }) {
  const [openPath, setOpenPath] = useState<string | null>(files[0]?.path ?? null);
  if (!files.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-2 text-xs font-medium">
        <FileDiff className="size-3.5" /> Changes in last build · {files.length} file{files.length === 1 ? "" : "s"}
      </div>
      {files.map((f) => (
        <FileBlock key={f.path} f={f} open={openPath === f.path} onToggle={() => setOpenPath((p) => (p === f.path ? null : f.path))} />
      ))}
    </div>
  );
}
