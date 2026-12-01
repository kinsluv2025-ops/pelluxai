import { PublishControls } from "@/components/publish-controls";
import { ProjectIcon, imageFileToIcon } from "@/components/project-icon";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Copy, Globe, Loader2, Settings } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getPublishState, setProjectDomain, verifyProjectDomain } from "@/lib/project-build.functions";
import { SITE_URL } from "@/lib/site";
import { SupabaseConnect } from "@/components/supabase-connect";
import { ProjectAuthSettings } from "@/components/project-auth-settings";
import { ProjectAiKeySettings } from "@/components/project-ai-key-settings";
import { Textarea } from "@/components/ui/textarea";
import { updateProject } from "@/lib/app.functions";
import { ProjectAdminPanel } from "@/components/project-admin-panel";
import { ProjectListingSettings } from "@/components/project-listing-settings";
import { DeleteProjectDialog } from "@/components/delete-project-dialog";
import { useNavigate } from "@tanstack/react-router";
import { ProjectCodeProtection } from "@/components/project-code-protection";
import { BuildPanel, DatabasePanel, DatabaseStatus, SecurityPanel, SeoPanel, StoragePanel } from "@/components/project-health-panels";

function CopyCell({ value, wrap = false }: { value: string; wrap?: boolean }) {
  return (
    <Button
      type="button"
      variant="ghost"
      className={`h-auto min-w-0 justify-start gap-1 p-0 text-left text-xs hover:text-primary ${wrap ? "w-full whitespace-normal" : ""}`}
      onClick={() => {
        void navigator.clipboard.writeText(value);
        toast.success("Copied");
      }}
    >
      <span className={wrap ? "min-w-0 break-all whitespace-normal" : "truncate"}>{value}</span>
      <Copy className="size-3 shrink-0 opacity-60" />
    </Button>
  );
}

export function ProjectSettingsDialog({
  projectId,
  projectName,
  projectDescription,
  projectIconUrl,
  open,
  onOpenChange,
  tab,
  onTabChange,
  showTrigger = true,
}: {
  showTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  tab?: string;
  onTabChange?: (tab: string) => void;
  projectId: string;
  projectName: string;
  projectDescription?: string | null | undefined;
  projectIconUrl?: string | null | undefined;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const saveIcon = useMutation({
    mutationFn: (iconUrl: string | null) =>
      updateProject({ data: { id: projectId, name: projectName, description: projectDescription ?? null, iconUrl } }),
    onSuccess: async (_r, v) => {
      toast.success(v ? "Icon updated" : "Icon removed");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the icon."),
  });
  const [name, setName] = useState(projectName);
  const [desc, setDesc] = useState(projectDescription ?? "");
  useEffect(() => setName(projectName), [projectName]);
  useEffect(() => setDesc(projectDescription ?? ""), [projectDescription]);
  const saveGeneral = useMutation({
    mutationFn: () => updateProject({ data: { id: projectId, name: name.trim(), description: desc } }),
    onSuccess: async () => {
      toast.success("Project updated");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  const state = useQuery({
    queryKey: ["publish-state", projectId],
    queryFn: () => getPublishState({ data: { projectId } }),
    staleTime: 0,
    refetchOnMount: "always",
  });
  const [domain, setDomain] = useState("");
  useEffect(() => {
    if (state.data) setDomain(state.data.customDomain ?? "");
  }, [state.data]);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["publish-state", projectId] });

  const saveDomain = useMutation({
    mutationFn: (value: string | null) => setProjectDomain({ data: { projectId, domain: value } }),
    onSuccess: async (r, value) => {
      toast.success(value ? "Domain saved. Add the DNS record below." : "Domain disconnected");
      if (r.hostingNote) toast.message(r.hostingNote);
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the domain."),
  });
  const verify = useMutation({
    mutationFn: () => verifyProjectDomain({ data: { projectId } }),
    onSuccess: async (r) => {
      if (r.verified) toast.success("Domain connected");
      else toast.error(r.message);
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not check the domain."),
  });

  const saved = state.data?.customDomain ?? null;
  const visibleDnsRecords = state.data?.dnsRecords ?? [];
  const verified = Boolean(state.data?.domainVerified);
  const live = Boolean(state.data?.isPublished);
  const parts = saved?.split(".") ?? [];
  const host = parts.length > 2 ? parts.slice(0, -2).join(".") : "@";
  const target = SITE_URL.replace("https://", "");

  return (
    <Dialog {...(open === undefined ? {} : { open, onOpenChange: (o: boolean) => onOpenChange?.(o) })}>
      {showTrigger && <DialogTrigger asChild>
        <Button size="sm" variant="outline" aria-label="Project settings">
          <Settings className="size-3.5" /> Settings
        </Button>
      </DialogTrigger>}
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Project settings</DialogTitle>
          <DialogDescription>{projectName}</DialogDescription>
        </DialogHeader>
        <Tabs {...(tab === undefined ? { defaultValue: "general" } : { value: tab, onValueChange: (v: string) => onTabChange?.(v) })}>
          <TabsList className="flex h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="domains">Domains</TabsTrigger>
            <TabsTrigger value="auth">Sign-in</TabsTrigger>
            <TabsTrigger value="database">Database</TabsTrigger>
            <TabsTrigger value="backend">Data</TabsTrigger>
            <TabsTrigger value="checks">Checks</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
          </TabsList>
          <TabsContent value="backend" className="space-y-6">
            <DatabasePanel projectId={projectId} />
            <StoragePanel projectId={projectId} />
          </TabsContent>
          <TabsContent value="database" className="space-y-4">
            <DatabaseStatus projectId={projectId} />
            <div className="rounded-md border border-border p-3">
              <SupabaseConnect projectId={projectId} />
            </div>
          </TabsContent>
          <TabsContent value="checks" className="space-y-6">
            <BuildPanel projectId={projectId} />
            <SeoPanel projectId={projectId} />
            <SecurityPanel projectId={projectId} />
          </TabsContent>
          <TabsContent value="advanced" className="space-y-4 pt-3 text-sm">
            <p className="text-xs text-muted-foreground">Optional. Most projects work without changing anything here.</p>
            <details className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">Use your own AI keys</summary>
              <ProjectAiKeySettings projectId={projectId} />
            </details>
            <details className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">Project admin</summary>
              <ProjectAdminPanel projectId={projectId} />
            </details>
            <details className="rounded-md border border-border p-3" open>
              <summary className="cursor-pointer font-medium">Code protection</summary>
              <ProjectCodeProtection projectId={projectId} />
            </details>
            <details className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">Marketplace listing</summary>
              <div className="pt-3"><ProjectListingSettings projectId={projectId} /></div>
            </details>
          </TabsContent>


          <TabsContent value="general" className="space-y-2 pt-3 text-sm">
            <div className="flex items-center gap-3">
              <ProjectIcon name={projectName} iconUrl={projectIconUrl} className="size-14" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" asChild disabled={saveIcon.isPending}>
                  <label className="cursor-pointer">
                    {saveIcon.isPending && <Loader2 className="size-4 animate-spin" />}Upload icon
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          saveIcon.mutate(await imageFileToIcon(f));
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : "Could not read that image.");
                        }
                      }}
                    />
                  </label>
                </Button>
                {projectIconUrl && (
                  <Button size="sm" variant="ghost" disabled={saveIcon.isPending} onClick={() => saveIcon.mutate(null)}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">Project name</span>
              <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-muted-foreground">Description</span>
              <Textarea value={desc} maxLength={500} rows={3} onChange={(e) => setDesc(e.target.value)} />
            </label>
            <Button
              size="sm"
              onClick={() => saveGeneral.mutate()}
              disabled={saveGeneral.isPending || !name.trim() || (name === projectName && desc === (projectDescription ?? ""))}
            >
              {saveGeneral.isPending && <Loader2 className="size-4 animate-spin" />}Save changes
            </Button>
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between"><span className="font-medium">Project ID</span><span className="flex items-center gap-1 text-xs text-primary"><CheckCircle2 className="size-3" />Verified owner</span></div>
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
                                <span className="text-muted-foreground">Project ID</span><CopyCell value={projectId} />
                <span className="text-muted-foreground">DNS verify</span><CopyCell value={`pellux_verify=${projectId}`} />
              </div>
            </div>
            <PublishControls projectId={projectId} projectName={projectName} />
            <div className="flex justify-between"><span className="text-muted-foreground">Custom domain</span><span>{saved ?? "None"}</span></div>
            <div className="mt-4 space-y-2 rounded-md border border-destructive/40 p-3">
              <p className="font-medium text-destructive">Delete project</p>
              <p className="text-xs text-muted-foreground">Permanently remove this project and everything in it.</p>
              <DeleteProjectDialog projectId={projectId} projectName={projectName} onDeleted={() => { onOpenChange?.(false); void navigate({ to: "/build" }); }} />
            </div>
          </TabsContent>

          <TabsContent value="domains" className="space-y-3 pt-3">
            <p className="text-xs text-muted-foreground">Pellux AI hosts your project at pelluxai.com. Connect your own address below.</p>
            <div className="flex gap-2">
              <Input value={domain} placeholder="app.yoursite.com" onChange={(e) => setDomain(e.target.value.toLowerCase().trim())} aria-label="Custom domain" />
              <Button size="sm" onClick={() => saveDomain.mutate(domain || null)} disabled={saveDomain.isPending || domain === (saved ?? "")}>
                {saveDomain.isPending && <Loader2 className="size-4 animate-spin" />}Save
              </Button>
            </div>

            {!saved && <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">No domain connected yet.</p>}

            {saved && (
              <div className="space-y-3 rounded-md border border-border p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1 font-medium"><Globe className="size-3.5" />{saved}</span>
                  <span className={`flex items-center gap-1 ${verified ? "text-primary" : "text-muted-foreground"}`}>
                    {verified ? <CheckCircle2 className="size-3.5" /> : <Clock className="size-3.5" />}
                    {verified ? (live ? "Active" : "Connected — publish to go live") : "Waiting for DNS"}
                  </span>
                </div>
                <p className="text-muted-foreground">Add these Pellux AI hosting records at your DNS provider. DNS values use an IP address or hostname, never https:// or a trailing slash.</p>
                {visibleDnsRecords.length ? <div className="min-w-0 space-y-3">{visibleDnsRecords.map(record => <div key={`${record.type}:${record.name}`} className="min-w-0 space-y-1 border-b border-border pb-2"><span className="font-medium">{record.type}</span><CopyCell value={record.name} wrap/><CopyCell value={record.value} wrap/></div>)}{state.data?.cloudflare && <div className="min-w-0 space-y-2 rounded-md border border-border p-2"><p className="font-medium">Secure connection: {state.data.cloudflare.status === "active" && state.data.cloudflare.sslStatus === "active" ? "Active" : `Pending (${state.data.cloudflare.status}, SSL ${state.data.cloudflare.sslStatus})`}</p>{state.data.cloudflare.records.map(r => <div key={`${r.type}:${r.name}`} className="min-w-0 space-y-1"><span className="font-medium">{r.type}</span><CopyCell value={r.name} wrap/><CopyCell value={r.value} wrap/></div>)}{state.data.cloudflare.errors.map(e => <p key={e} className="text-destructive">{e}</p>)}</div>}<p className="text-muted-foreground">A records send visitors to Pellux AI. The _pelluxai TXT records prove this project owns the domain. Add all of them; once they resolve, click Check DNS.</p></div> : <>
                <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-1 font-mono">
                  <span className="text-muted-foreground">Type</span>
                  <span className="text-muted-foreground">Name</span>
                  <span className="text-muted-foreground">Value</span>
                  <span>{host === "@" ? "ALIAS" : "CNAME"}</span>
                  <CopyCell value={host} />
                  <CopyCell value={target} />
                </div>
                {host === "@" && (
                  <p className="text-muted-foreground">Root domains: use ALIAS/ANAME or CNAME flattening. If your provider doesn't support it, use a subdomain like app or www.</p>
                )}
                </>}
                <p className="text-muted-foreground">Keep your email records unchanged.</p>
                {!live && <p className="text-muted-foreground">The project must be published to show on this domain.</p>}
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => verify.mutate()} disabled={verify.isPending}>
                    {verify.isPending && <Loader2 className="size-4 animate-spin" />}Check DNS
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => { if (window.confirm(`Disconnect ${saved} from this project? Visitors will no longer reach it at this address.`)) { setDomain(""); saveDomain.mutate(null); } }} disabled={saveDomain.isPending}>
                    {saveDomain.isPending && <Loader2 className="size-4 animate-spin" />}Disconnect domain
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="auth" className="space-y-5 pt-3">
            <ProjectAuthSettings projectId={projectId} />
          </TabsContent>

        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
