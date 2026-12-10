import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, Loader2 } from "lucide-react";
import { Button } from "./ui/button";
import { checkProjectDomainHealth } from "@/lib/project-domain-health.functions";
import { suggestedDomainFix } from "@/lib/domain-health";

export function ProjectDomainHealth({ projectId, domain }: { projectId: string; domain: string }) {
  const run = useServerFn(checkProjectDomainHealth);
  const check = useMutation({ mutationFn: () => run({ data: { projectId } }) });
  const result = check.data?.projectId === projectId && check.data.domain === domain ? check.data : null;
  return <section className="min-w-0 space-y-3 border-t border-border pt-3 text-xs" aria-label="Domain health">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium">Domain health</h3>
      <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
        {check.isPending ? <Loader2 className="size-4 animate-spin" /> : <Activity className="size-4" />}
        {check.isPending ? "Checking…" : "Run health check"}
      </Button>
    </div>
    {check.error && <p role="alert" className="break-words text-destructive">{check.error instanceof Error ? check.error.message : "Could not finish checks. Try again."}</p>}
    {result && <div aria-live="polite" className="space-y-4">
      {!result.published && <p className="text-destructive">This project is not published.</p>}
      {result.results.map(item => <div key={item.host} className="min-w-0 space-y-2">
        <h4 className="break-all font-medium">{item.host}</h4>
        {item.checks.map(row => <div key={row.name} className="space-y-1 break-words">
          <p><span className={row.level === "ok" ? "text-primary" : row.level === "fail" ? "text-destructive" : "text-muted-foreground"}>{row.level === "ok" ? "✓" : row.level === "fail" ? "✕" : "!"} {row.name}</span> — {row.detail}</p>
          {row.level !== "ok" && <p className="text-muted-foreground">{suggestedDomainFix(row)}</p>}
        </div>)}
      </div>)}
      <p className="text-muted-foreground">Checked {new Date(result.checkedAt).toLocaleString()}</p>
    </div>}
  </section>;
}