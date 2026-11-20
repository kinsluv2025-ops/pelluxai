import { useEffect, useRef, useState } from "react";
import { ChevronDown, Terminal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type ConsoleLine = { level: "log" | "info" | "warn" | "error"; text: string; at: number };

export function PreviewConsole({ lines, onClear, onRun }: { lines: ConsoleLine[]; onClear: () => void; onRun: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const [cmd, setCmd] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  const errors = lines.filter((l) => l.level === "error").length;
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "nearest" }); }, [lines, open]);
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium hover:bg-muted/50">
        <Terminal className="size-3.5" /> Console
        <span className="text-muted-foreground">{lines.length} line{lines.length === 1 ? "" : "s"}</span>
        {errors > 0 && <span className="rounded-full bg-destructive/15 px-1.5 text-destructive">{errors} error{errors === 1 ? "" : "s"}</span>}
        <span className="flex-1" />
        <ChevronDown className={cn("size-3.5 transition-transform", !open && "-rotate-90")} />
      </button>
      {open && (
        <div className="border-t border-border bg-foreground/95 text-background">
          <div className="max-h-64 overflow-auto px-3 py-2 font-mono text-[11px] leading-5">
            {lines.length === 0 && <div className="opacity-60">No output yet. Use the app or type a command below.</div>}
            {lines.map((l, k) => (
              <div key={k} className={cn("whitespace-pre-wrap break-all", l.level === "error" && "text-destructive", l.level === "warn" && "text-primary")}>
                <span className="opacity-50">{new Date(l.at).toLocaleTimeString()} </span>{l.text}
              </div>
            ))}
            <div ref={end} />
          </div>
          <form
            className="flex items-center gap-2 border-t border-background/20 px-3 py-1.5 font-mono text-[11px]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cmd.trim()) return;
              onRun(cmd);
              setHistory((h) => [...h, cmd].slice(-50));
              setHi(-1);
              setCmd("");
            }}
          >
            <span className="opacity-60">›</span>
            <input
              aria-label="Console command"
              value={cmd}
              onChange={(e) => setCmd(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && history.length) { const n = hi < 0 ? history.length - 1 : Math.max(0, hi - 1); setHi(n); setCmd(history[n]!); e.preventDefault(); }
                if (e.key === "ArrowDown" && hi >= 0) { const n = hi + 1; if (n >= history.length) { setHi(-1); setCmd(""); } else { setHi(n); setCmd(history[n]!); } e.preventDefault(); }
              }}
              placeholder="Run JavaScript in the preview, e.g. document.title"
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-50"
            />
            <button type="button" aria-label="Clear console" onClick={onClear} className="opacity-60 hover:opacity-100"><Trash2 className="size-3.5" /></button>
          </form>
        </div>
      )}
    </div>
  );
}
