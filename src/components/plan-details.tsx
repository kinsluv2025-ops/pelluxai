import { useState } from "react";
import { ChevronDown, FileCode2, ListChecks } from "lucide-react";
import { cn } from "@/lib/utils";

/** Turns a short markdown plan into numbered steps with file badges, like Lovable's plan cards. */
export function parsePlanSteps(plan: string): { text: string; files: string[]; subs: string[] }[] {
  const steps: { text: string; files: string[]; subs: string[] }[] = [];
  for (const raw of plan.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const num = line.match(/^(\d+)[.)]\s+(.*)$/);
    const sub = line.match(/^[-*•]\s+(.*)$/);
    if (num || !steps.length || (!sub && !raw.startsWith(" "))) {
      steps.push({ text: (num?.[2] ?? sub?.[1] ?? line), files: [], subs: [] });
    } else {
      steps[steps.length - 1]!.subs.push(sub?.[1] ?? line);
    }
  }
  for (const s of steps) {
    const all = [s.text, ...s.subs].join(" ");
    s.files = [...new Set(all.match(/[\w./-]+\.(tsx?|jsx?|css|html|json|md|sql)\b/g) ?? [])];
  }
  return steps;
}

function clean(t: string) {
  return t.replace(/\*\*|`/g, "");
}

export function PlanDetails({ plan, defaultOpen = false }: { plan: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const steps = parsePlanSteps(plan);
  const files = [...new Set(steps.flatMap((s) => s.files))];
  return (
    <div className="rounded-md border border-border bg-background/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 font-medium">
          <ListChecks className="size-3.5 text-primary" /> Details
          <span className="text-muted-foreground">
            · {steps.length} step{steps.length === 1 ? "" : "s"}
            {files.length ? ` · ${files.length} file${files.length === 1 ? "" : "s"}` : ""}
          </span>
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border px-3 py-3">
          {files.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Files to change</p>
              <div className="flex flex-wrap gap-1">
                {files.map((f) => (
                  <span key={f} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                    <FileCode2 className="size-3" /> {f}
                  </span>
                ))}
              </div>
            </div>
          )}
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
                  {i + 1}
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-foreground">{clean(s.text)}</p>
                  {s.subs.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                      {s.subs.map((x, j) => <li key={j}>{clean(x)}</li>)}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
