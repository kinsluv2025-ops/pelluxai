import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, XCircle, MinusCircle, Loader2, RefreshCw, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ProjectSecretsButton } from "@/components/project-secrets-button";
import { AppDataExplorerButton } from "@/components/app-data-explorer-button";
import { AppDatabaseButton } from "@/components/app-database-button";
import { CloudBackendButton } from "@/components/cloud-backend-button";
import { runBackendSetup } from "@/lib/backend-setup.functions";
import { overallStatus, type SetupStep } from "@/lib/backend-setup";

const ICON = { ok: CheckCircle2, fixed: CheckCircle2, warning: AlertTriangle, failed: XCircle, skipped: MinusCircle };
const TONE = { ok: "text-primary", fixed: "text-primary", warning: "text-amber-500", failed: "text-destructive", skipped: "text-muted-foreground" };

/** One Backend entry point; the app's database and data storage are switched on automatically. */
export function BackendHub({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const done = useRef<string | null>(null);
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const [overall, setOverall] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    runBackendSetup({ data: { projectId } })
      .then((r) => { setSteps(r.steps); setOverall(r.overall); qc.invalidateQueries({ queryKey: ["app-db", projectId] }); })
      .catch(() => { done.current = null; setOverall("failed"); })
      .finally(() => setBusy(false));
  };
  const [retrying, setRetrying] = useState<string | null>(null);
  const retry = (id: SetupStep["id"]) => {
    setRetrying(id);
    runBackendSetup({ data: { projectId, only: id as "database" | "rules" | "secrets" | "cloud" } })
      .then((r) => setSteps((prev) => {
        const next = (prev ?? []).map((st) => r.steps.find((n) => n.id === st.id) ?? st);
        setOverall(overallStatus(next));
        return next;
      }))
      .catch(() => {})
      .finally(() => setRetrying(null));
  };
  useEffect(() => {
    if (done.current === projectId) return;
    done.current = projectId;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><Server className="size-4" /> Backend</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-2 text-sm font-medium"><span className={`size-2 shrink-0 rounded-full ${overall === "failed" ? "bg-destructive" : overall === "attention" ? "bg-amber-500" : "bg-primary"}`} /> {busy ? "Setting up…" : overall === "failed" ? "Setup needs a retry" : overall === "attention" ? "Needs attention" : "Pellux Cloud ready"}</p>
          <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={run} disabled={busy} aria-label="Run setup check">{busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</Button>
        </div>
        <ul className="space-y-2" aria-label="Backend setup steps">
          {(steps ?? []).map((st) => { const I = ICON[st.status]; return (
            <li key={st.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 text-xs">
              <I className={`mt-0.5 size-4 ${TONE[st.status]}`} />
              <div className="min-w-0"><p className="font-medium">{st.label}</p><p className="text-muted-foreground">{st.detail}</p>
                {st.status === "failed" && <Button variant="outline" size="sm" className="mt-1 h-7 gap-1 text-xs" disabled={busy || retrying !== null} onClick={() => retry(st.id)}>{retrying === st.id ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />} Retry this step</Button>}</div>
            </li>); })}
        </ul>
        <div className="grid gap-2 [&_button]:w-full [&_button]:justify-start">
          <AppDataExplorerButton projectId={projectId} />
          <AppDatabaseButton projectId={projectId} />
          <ProjectSecretsButton projectId={projectId} />
          <CloudBackendButton projectId={projectId} />
        </div>
      </PopoverContent>
    </Popover>
  );
}
