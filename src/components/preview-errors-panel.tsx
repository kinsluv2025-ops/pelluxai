import { useState } from "react";
import { AlertTriangle, ChevronDown, Loader2, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fixHints } from "@/lib/error-hints";
import { cn } from "@/lib/utils";

/** Lists every preview error on its own card with an explanation and a free "Try to fix" button. */
export function PreviewErrorsPanel(props: {
  errors: string[];
  busy: boolean;
  freeLeft: number | null;
  onFix: (error: string) => void;
  onFixAll: () => void;
  onDismiss: (error: string) => void;
  onDismissAll: () => void;
}) {
  const [open, setOpen] = useState(true);
  const [fixing, setFixing] = useState<string | null>(null);
  const n = props.errors.length;
  if (!n) return null;
  return (
    <div role="alert" className="overflow-hidden rounded-xl border border-destructive/50 bg-destructive/5 text-xs">
      <div className="flex flex-wrap items-center gap-2 border-b border-destructive/30 px-3 py-2">
        <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-destructive" onClick={() => setOpen((o) => !o)}>
          <AlertTriangle className="size-3.5 shrink-0" />
          {n} error{n > 1 ? "s" : ""} in the preview
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
        {props.freeLeft !== null && <span className="text-[11px] text-muted-foreground">Fixes are free · {props.freeLeft} left today</span>}
        {n > 1 && (
          <Button size="sm" disabled={props.busy} onClick={() => { setFixing("all"); props.onFixAll(); }}>
            {props.busy && fixing === "all" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Try to fix all {n}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={props.onDismissAll} aria-label="Dismiss all preview errors">Dismiss</Button>
      </div>
      {open && (
        <ol className="max-h-72 space-y-2 overflow-y-auto p-2">
          {props.errors.map((e, i) => (
            <li key={e} className="space-y-1.5 rounded-lg border border-border bg-card p-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">Error {i + 1}</p>
                <button aria-label={`Dismiss error ${i + 1}`} onClick={() => props.onDismiss(e)} className="text-muted-foreground hover:text-foreground">
                  <X className="size-3.5" />
                </button>
              </div>
              <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded bg-muted px-2 py-1 font-mono text-[11px] text-destructive">{e}</pre>
              <ul className="ml-4 list-disc space-y-0.5 text-muted-foreground">
                {fixHints(e).map((h) => <li key={h}>{h}</li>)}
              </ul>
              <Button size="sm" variant="outline" disabled={props.busy} onClick={() => { setFixing(e); props.onFix(e); }}>
                {props.busy && fixing === e ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Try to fix · Free
              </Button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
