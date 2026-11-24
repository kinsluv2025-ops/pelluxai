import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ProjectSecretsButton } from "@/components/project-secrets-button";
import { AppDataExplorerButton } from "@/components/app-data-explorer-button";
import { AppDatabaseButton } from "@/components/app-database-button";
import { CloudBackendButton } from "@/components/cloud-backend-button";
import { ensureAppDatabase } from "@/lib/app-database.functions";

/** One Backend entry point; the app's database and data storage are switched on automatically. */
export function BackendHub({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (done.current === projectId) return;
    done.current = projectId;
    ensureAppDatabase({ data: { projectId } })
      .then(() => qc.invalidateQueries({ queryKey: ["app-db", projectId] }))
      .catch(() => { done.current = null; });
  }, [projectId, qc]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><Server className="size-4" /> Backend</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <p className="flex items-center gap-2 text-sm font-medium"><span className="size-2 rounded-full bg-primary" /> Pellux Cloud on</p>
        <p className="text-xs text-muted-foreground">Data storage and a private database are ready automatically.</p>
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
