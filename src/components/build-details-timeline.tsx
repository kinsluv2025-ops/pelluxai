import { useState } from "react";
import { CheckCircle2, ChevronDown, Circle, Coins, Loader2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type BuildStep = { label: string; status: "pending" | "running" | "done" | "error"; ms?: number; detail?: string };
export type BuildRun = {
  id: string;
  prompt: string;
  tier: "fast" | "deep";
  startedAt: number;
  steps: BuildStep[];
  creditsSpent?: number;
  balanceAfter?: number | null;
  files?: string[];
};

function StepIcon({ s }: { s: BuildStep["status"] }) {
  if (s === "done") return <CheckCircle2 className="size-3.5 text-primary" />;
  if (s === "running") return <Loader2 className="size-3.5 animate-spin text-primary" />;
  if (s === "error") return <XCircle className="size-3.5 text-destructive" />;
  return <Circle className="size-3.5 text-muted-foreground" />;
}

export function BuildDetailsTimeline({ runs }: { runs: BuildRun[] }) {
  const [open, setOpen] = useState<string | null>(runs[0]?.id ?? null);
  if (!runs.length) return null;
  const total = runs.reduce((n, r) => n + (r.creditsSpent ?? 0), 0);
  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3 text-xs">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Build details</p>
        <span className="flex items-center gap-1 text-muted-foreground">
          <Coins className="size-3.5" /> {total} credits this session
        </span>
      </div>
      <ul className="space-y-2">
        {runs.map((r) => {
          const isOpen = open === r.id;
          const totalMs = r.steps.reduce((n, s) => n + (s.ms ?? 0), 0);
          const failed = r.steps.some((s) => s.status === "error");
          const running = r.steps.some((s) => s.status === "running");
          return (
            <li key={r.id} className="rounded-lg border border-border">
              <button className="flex w-full items-center gap-2 p-2 text-left" onClick={() => setOpen(isOpen ? null : r.id)}>
                <StepIcon s={running ? "running" : failed ? "error" : "done"} />
                <span className="flex-1 truncate">{r.prompt}</span>
                {r.creditsSpent != null && <span className="rounded bg-primary/15 px-1.5 py-0.5 text-primary">−{r.creditsSpent}</span>}
                <ChevronDown className={cn("size-3.5 transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="space-y-2 border-t border-border p-2">
                  <ol className="relative space-y-1.5 border-l border-border pl-3">
                    {r.steps.map((s, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <StepIcon s={s.status} />
                        <div className="flex-1">
                          <span>{s.label}</span>
                          {s.detail && <p className="text-muted-foreground">{s.detail}</p>}
                        </div>
                        {s.ms != null && <span className="text-muted-foreground">{(s.ms / 1000).toFixed(1)}s</span>}
                      </li>
                    ))}
                  </ol>
                  <div className="grid grid-cols-3 gap-1 rounded-md bg-muted/40 p-2 text-center">
                    <div><p className="text-muted-foreground">Mode</p><p className="capitalize">{r.tier === "deep" ? "Deep" : "Fast"}</p></div>
                    <div><p className="text-muted-foreground">Time</p><p>{(totalMs / 1000).toFixed(1)}s</p></div>
                    <div><p className="text-muted-foreground">Credits</p><p>{r.creditsSpent ?? 0}{r.balanceAfter != null ? ` · ${r.balanceAfter} left` : ""}</p></div>
                  </div>
                  {r.files?.length ? (
                    <ul className="space-y-0.5 font-mono">
                      {r.files.map((f) => <li key={f} className="truncate">{f}</li>)}
                    </ul>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
