import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, XCircle, MinusCircle, Loader2, RefreshCw, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConnectorsDirectory } from "@/components/connectors-directory";
import { ProjectAuthSettings } from "@/components/project-auth-settings";
import { GithubExportDialog } from "@/components/github-export-dialog";
import { ProjectConnectionSection } from "@/components/project-menu-sheet";
import { SupabaseConnect } from "@/components/supabase-connect";
import { ConnectSupabaseLink } from "@/components/connect-supabase-link";
import { SupabaseAccountControls } from "@/components/supabase-account-controls";
import { DatabaseStatus, StoragePanel } from "@/components/project-health-panels";
import { ProjectSecretsButton } from "@/components/project-secrets-button";
import { AppDataExplorerButton } from "@/components/app-data-explorer-button";
import { AppDatabaseButton } from "@/components/app-database-button";
import { CloudBackendButton } from "@/components/cloud-backend-button";
import { runBackendSetup } from "@/lib/backend-setup.functions";
import { overallStatus, type SetupStep } from "@/lib/backend-setup";

const ICON = { ok: CheckCircle2, fixed: CheckCircle2, warning: AlertTriangle, failed: XCircle, skipped: MinusCircle };
const TONE = { ok: "text-primary", fixed: "text-primary", warning: "text-amber-500", failed: "text-destructive", skipped: "text-muted-foreground" };

/** Project connections only; platform credentials remain in the private Admin panel. */
export function ProjectIntegrationsHub({ projectId, projectName, open, onOpenChange }: { projectId: string; projectName: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient();
  const done = useRef<string | null>(null);
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const [overall, setOverall] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("connectors");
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="shrink-0 gap-2"><Plug className="size-4" /> Integrations</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Project integrations</DialogTitle>
          <DialogDescription>Connections for {projectName}. Project secrets stay private; platform-wide setup stays in Admin.</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-5">
            <TabsTrigger value="connectors" className="col-span-2 sm:col-span-1">Connectors</TabsTrigger>
            <TabsTrigger value="cloud">Cloud & data</TabsTrigger>
            <TabsTrigger value="auth">Auth & OAuth</TabsTrigger>
            <TabsTrigger value="secrets">Secrets</TabsTrigger>
            <TabsTrigger value="services">Services & APIs</TabsTrigger>
          </TabsList>
          <TabsContent value="connectors">
            <ConnectorsDirectory onOpen={setTab} hint="Tap a connector to set it up for this project. Connectors marked Added in Admin are managed in the private Admin panel; their keys are never shown here." />
          </TabsContent>
          <TabsContent value="cloud" className="space-y-4">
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
          <CloudBackendButton projectId={projectId} />
        </div>
        <DatabaseStatus projectId={projectId} />
        <StoragePanel projectId={projectId} />
        <section className="space-y-3 rounded-lg border border-border p-3">
          <h3 className="text-sm font-medium">Supabase connection</h3>
          <ConnectSupabaseLink projectId={projectId} />
          <SupabaseAccountControls projects={[{ id: projectId, name: projectName }]} />
        </section>
        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">Connect an existing external database</summary>
          <div className="pt-3"><SupabaseConnect projectId={projectId} /></div>
        </details>
          </TabsContent>
          <TabsContent value="auth"><ProjectAuthSettings projectId={projectId} /></TabsContent>
          <TabsContent value="secrets" className="space-y-3">
            <p className="text-sm text-muted-foreground">Manage this project's private API keys and environment settings. Saved secrets are masked, not published to visitors.</p>
            <ProjectSecretsButton projectId={projectId} />
          </TabsContent>
          <TabsContent value="services" className="space-y-3">
            <section className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div className="min-w-0"><h3 className="text-sm font-medium">GitHub</h3><p className="text-xs text-muted-foreground">Connect your account and send this project's files to a repository.</p></div>
              <GithubExportDialog projectId={projectId} projectName={projectName} />
            </section>
            {([['payments', 'Payments'], ['emails', 'Email & sender domain'], ['agents', 'Developer APIs & MCP'], ['ai', 'Pellux AI']] as const).map(([section, label]) => (
              <details key={section} className="rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-sm font-medium">{label}</summary>
                <div className="pt-3"><ProjectConnectionSection section={section} projectId={projectId} /></div>
              </details>
            ))}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
