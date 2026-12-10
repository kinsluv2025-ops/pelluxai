import { useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import type { BuildRun } from "@/components/build-details-timeline";
import { cn } from "@/lib/utils";

/** Collapsible live status for the running build, shown above the message box. */
export function BuildStatusPanel({ run }: { run: BuildRun }) {
  const [open, setOpen] = useState(false);
  const total = run.steps.length || 1;
  const done = run.steps.filter((s) => s.status === "done").length;
  const current = run.steps.find((s) => s.status === "running") ?? run.steps.find((s) => s.status === "pending");
  const pct = Math.min(95, Math.round(((done + (current?.status === "running" ? 0.5 : 0)) / total) * 100));
  const lastNote = run.notes?.[run.notes.length - 1];
  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 text-xs" role="status" aria-live="polite">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 px-3 py-2 text-left">
        <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
        <span className="min-w-0 truncate font-medium">{current?.label ?? "Finishing up"}…</span>
        <span className="shrink-0 tabular-nums text-muted-foreground">{done}/{total}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div className="mx-3 mb-2 h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
      {open && (
        <div className="space-y-1.5 border-t border-primary/20 px-3 py-2">
          {run.steps.map((s) => (
            <p key={s.label} className={cn("flex items-center gap-2", s.status === "pending" && "text-muted-foreground")}>
              <span className={cn("size-1.5 shrink-0 rounded-full", s.status === "done" ? "bg-emerald-500" : s.status === "running" ? "bg-primary" : s.status === "error" ? "bg-destructive" : "bg-muted-foreground/40")} />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              {s.detail && <span className="shrink-0 truncate text-muted-foreground">{s.detail}</span>}
            </p>
          ))}
          {lastNote && <p className="break-words text-muted-foreground">{lastNote}</p>}
        </div>
      )}
    </div>
  );
}
