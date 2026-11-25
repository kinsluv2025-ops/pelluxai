import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProjectSettingsDialog } from "@/components/project-settings-dialog";
import { listProjects } from "@/lib/app.functions";

export function AccountDomains() {
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => listProjects() });
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState("domains");
  const project = projects.data?.find((item) => item.id === selected);
  return (
    <section id="domains" className="space-y-3 border-b border-border pb-6">
      <h2 className="font-medium">Domains & DNS records</h2>
      {projects.isPending && <p className="text-sm text-muted-foreground">Loading domains…</p>}
      {projects.isError && <Button variant="outline" onClick={() => void projects.refetch()}>Retry loading domains</Button>}
      {projects.data?.length === 0 && <p className="text-sm text-muted-foreground">No projects yet.</p>}
      <div className="divide-y divide-border">
        {projects.data?.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 py-3"><span className="min-w-0 break-words text-sm">{item.name}</span><Button variant="outline" size="sm" className="shrink-0" onClick={() => { setTab("domains"); setSelected(item.id); }}><Globe className="size-4" />DNS records</Button></div>)}
      </div>
      {project && <ProjectSettingsDialog projectId={project.id} projectName={project.name} projectDescription={project.description} open onOpenChange={(open) => { if (!open) setSelected(null); }} tab={tab} onTabChange={setTab} />}
    </section>
  );
}