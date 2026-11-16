import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { shouldEscalate, ESCALATE_AFTER_TRIES } from "@/lib/free-fix";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, ShieldCheck, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { securityScan, type HealthFile, type SecurityIssue } from "@/lib/project-health";
import { cn } from "@/lib/utils";

const SEVERITY_STYLE: Record<SecurityIssue["severity"], string> = {
  high: "border-destructive/50 bg-destructive/10 text-destructive",
  medium: "border-primary/40 bg-primary/10 text-primary",
  low: "border-border bg-muted text-muted-foreground",
};

export function describeIssue(i: SecurityIssue) {
  return `${i.label} (${i.severity}) in ${i.path} line ${i.line}: ${i.explain}`;
}

/** Header button: runs a security check on the project files and offers a free "Try to fix" per issue. */
export function ProjectSecurityButton(props: {
  files: HealthFile[];
  busy: boolean;
  freeLeft: number | null;
  onFix: (problem: string) => void;
  projectId?: string;
  onEscalate?: (problem: string, tries: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [fixing, setFixing] = useState<string | null>(null);
  const issues = useMemo(() => securityScan(props.files, true), [props.files]);
  const high = issues.filter((i) => i.severity === "high").length;
  const storeKey = `plx-fix-tries:${props.projectId ?? "x"}`;
  const [tries, setTries] = useState<Record<string, number>>({});
  useEffect(() => {
    try { setTries(JSON.parse(localStorage.getItem(storeKey) || "{}")); } catch { /* storage blocked */ }
  }, [storeKey]);
  // Forget counts for issues that are gone (fixed).
  useEffect(() => {
    const live = new Set(issues.map((i) => `${i.path}:${i.line}:${i.label}`));
    setTries((t) => {
      const next = Object.fromEntries(Object.entries(t).filter(([k]) => live.has(k)));
      if (Object.keys(next).length === Object.keys(t).length) return t;
      try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [issues, storeKey]);
  const bump = (key: string) =>
    setTries((t) => {
      const next = { ...t, [key]: (t[key] ?? 0) + 1 };
      try { localStorage.setItem(storeKey, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  const escalate = (key: string, problem: string) => {
    setFixing(key);
    props.onEscalate?.(problem, tries[key] ?? ESCALATE_AFTER_TRIES);
    setOpen(false);
  };
  const fix = (key: string, problem: string) => {
    if (key !== "all") bump(key);
    setFixing(key);
    props.onFix(problem);
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Security" title={`Security${issues.length ? ` (${issues.length})` : ""}`} className={cn("relative", high > 0 && "border-destructive/60 text-destructive")}>
          {issues.length ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4" />}
          {issues.length ? <span className="absolute -right-1 -top-1 rounded-full bg-destructive px-1 text-[9px] leading-4 text-destructive-foreground">{issues.length}</span> : null}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Security check</DialogTitle>
          <DialogDescription>
            Pellux checked every file for leaked keys, risky code and insecure links.
            {props.freeLeft !== null && <> Fixes are free · {props.freeLeft} left today.</>}
          </DialogDescription>
        </DialogHeader>
        {issues.length === 0 ? (
          <p className="flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm text-primary">
            <CheckCircle2 className="size-4" /> No security issues found.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                <b>{issues.length}</b> issue{issues.length === 1 ? "" : "s"} found{high ? <> · <span className="text-destructive">{high} high</span></> : null}
              </p>
              <Button
                size="sm"
                disabled={props.busy}
                onClick={() => fix("all", `Security check found ${issues.length} issue(s):\n${issues.slice(0, 12).map((i, n) => `${n + 1}. ${describeIssue(i)}`).join("\n")}`)}
              >
                {props.busy && fixing === "all" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Try to fix all
              </Button>
            </div>
            <ul className="space-y-2">
              {issues.map((i, n) => {
                const key = `${i.path}:${i.line}:${i.label}`;
                return (
                  <li key={`${key}-${n}`} className="space-y-2 rounded-lg border border-border bg-card p-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex items-center gap-1.5 font-medium">
                        <AlertTriangle className={cn("size-3.5", i.severity === "high" ? "text-destructive" : "text-muted-foreground")} />
                        {i.label}
                      </p>
                      <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase", SEVERITY_STYLE[i.severity])}>{i.severity}</span>
                    </div>
                    <p className="text-muted-foreground">{i.explain}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{i.path}:{i.line}</p>
                    {i.excerpt && <pre className="max-h-20 overflow-auto whitespace-pre-wrap break-all rounded bg-muted px-2 py-1 font-mono text-[11px]">{i.excerpt}</pre>}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={props.busy} onClick={() => fix(key, describeIssue(i))}>
                        {props.busy && fixing === key ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Try to fix · Free
                      </Button>
                      {shouldEscalate(tries[key] ?? 0) && props.onEscalate && (
                        <>
                          <Button size="sm" disabled={props.busy} onClick={() => escalate(key, describeIssue(i))}>
                            <Sparkles className="size-3.5" /> Fix with Lovable AI
                          </Button>
                          <span className="text-[11px] text-muted-foreground">Still not fixed after {tries[key]} tries</span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
