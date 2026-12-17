import { ProjectDescriptionEditor } from "./project-description-editor";
import { PublishControls } from "@/components/publish-controls";
import { ProjectIcon, imageFileToIcon } from "@/components/project-icon";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Copy, ExternalLink, Globe, Loader2, Settings } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getPublishState, setProjectDomain, verifyProjectDomain } from "@/lib/project-build.functions";
import { PUBLISH_DOMAIN, PUBLISH_DOMAIN_LIVE, SITE_URL } from "@/lib/site";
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
import { DomainRecordList } from "@/components/domain-record-list";
import { domainReadiness } from "@/lib/domain-readiness";
import { ProjectCustomTags } from "@/components/project-custom-tags";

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
  const [publishingDomain, setPublishingDomain] = useState(false);
  useEffect(() => {
    if (state.data) setDomain(state.data.customDomain ?? "");
  }, [state.data?.customDomain]);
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
      if (r.verified) toast.success("DNS verified. SSL and hostname status are shown separately.");
      else toast.error(r.message);
      setCompanionNote(r.companionNote ?? null);
      if (r.companionNote) toast.message(r.companionNote);
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not check the domain."),
  });

  const saved = state.data?.customDomain ?? null;
  const visibleDnsRecords = state.data?.dnsRecords ?? [];
  const verified = Boolean(state.data?.domainVerified);
  const live = Boolean(state.data?.isPublished);
  const hosting = state.data?.cloudflare ?? null;
  const companionHosting = state.data?.cloudflareCompanion ?? null;
  const [companionNote, setCompanionNote] = useState<string | null>(null);
  const readiness = domainReadiness(verified, live, hosting);
  const parts = saved?.split(".") ?? [];
  const apex = saved?.replace(/^www\./, "") ?? "";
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
            <TabsTrigger value="tags">Tags & files</TabsTrigger>
            <TabsTrigger value="advanced">Advanced</TabsTrigger>
          </TabsList>
          <TabsContent value="tags"><ProjectCustomTags projectId={projectId} /></TabsContent>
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
            <ProjectDescriptionEditor projectId={projectId} name={name} value={desc} onChange={setDesc} disabled={saveGeneral.isPending} />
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
            <div className="flex items-center justify-between gap-2"><span className="shrink-0 text-muted-foreground">Custom domain</span>{saved ? <a href={`https://${saved}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 break-all text-right text-primary underline-offset-2 hover:underline">{saved}<ExternalLink className="size-3 shrink-0" /></a> : <span>None</span>}</div>
            <div className="mt-4 space-y-2 rounded-md border border-destructive/40 p-3">
              <p className="font-medium text-destructive">Delete project</p>
              <p className="text-xs text-muted-foreground">Permanently remove this project and everything in it.</p>
              <DeleteProjectDialog projectId={projectId} projectName={projectName} onDeleted={() => { onOpenChange?.(false); void navigate({ to: "/build" }); }} />
            </div>
          </TabsContent>

          <TabsContent value="domains" className="space-y-3 pt-3">
            <div className="space-y-2 rounded-md border border-border p-3 text-xs text-muted-foreground">
              <p>Manage your projects and publish from pelluxai.com. Each project gets its own unique link name.</p>
              <p>For example, the link name “my” gives the published address my.{PUBLISH_DOMAIN}. This is a project address, not a separate account dashboard.</p>
              <p>{PUBLISH_DOMAIN_LIVE ? "Published projects use pelluxai.app. Your own verified domain can serve the same project." : "pelluxai.app addresses are not enabled yet. Use the working pelluxai.com/p/ link shown below until wildcard hosting is verified."}</p>
              <p>Only the project owner can save a domain or publish. Publishing does not verify DNS or activate an SSL certificate.</p>
            </div>
            <div className="flex min-w-0 gap-2">
              <Input className="min-w-0" value={domain} disabled={publishingDomain || saveDomain.isPending} placeholder="app.yoursite.com" onChange={(e) => setDomain(e.target.value.toLowerCase().trim())} aria-label="Custom domain" />
              <Button size="sm" onClick={() => saveDomain.mutate(domain || null)} disabled={publishingDomain || state.isLoading || state.isError || saveDomain.isPending || domain === (saved ?? "")}>
                {saveDomain.isPending && <Loader2 className="size-4 animate-spin" />}Save
              </Button>
            </div>
            <PublishControls projectId={projectId} projectName={projectName}
              disabled={saveDomain.isPending || verify.isPending || (domain !== (saved ?? "") && !domain)}
              onBusyChange={setPublishingDomain}
              saveDomain={domain && domain !== (saved ?? "") ? () => setProjectDomain({ data: { projectId, domain } }) : undefined}
            />

            {!saved && <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">No domain connected yet.</p>}

            {saved && (
              <div className="min-w-0 space-y-4 border-t border-border pt-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <a href={`https://${saved}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 break-all font-medium text-primary underline-offset-2 hover:underline"><Globe className="size-3.5 shrink-0" />{saved}<ExternalLink className="size-3 shrink-0" /></a>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { void navigator.clipboard.writeText(`https://${saved}`); toast.success("Link copied"); }}><Copy className="size-3.5" /> Copy</Button>
                    <Button size="sm" variant="outline" className="h-7 px-2 text-xs" asChild><a href={`https://${saved}`} target="_blank" rel="noreferrer">Visit</a></Button>
                  </div>
                </div>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 border-y border-border py-3">
                  {[
                    { label: "DNS & ownership", good: readiness.dnsVerified, value: verified ? "Verified" : "Waiting for DNS" },
                    { label: "SSL certificate", good: readiness.certificateActive, value: readiness.certificateActive ? "Active" : hosting ? hosting.sslStatus : "Not confirmed" },
                    { label: "Hostname routing", good: readiness.hostnameActive, value: readiness.hostnameActive ? "Active" : hosting ? hosting.status : "Not confirmed" },
                    { label: "Publication", good: live, value: live ? "Published" : "Not published" },
                  ].map(item => <div key={item.label} className="contents"><dt className="text-muted-foreground">{item.label}</dt><dd className={`flex min-w-0 items-center gap-1 break-words ${item.good ? "text-primary" : "text-muted-foreground"}`}>{item.good ? <CheckCircle2 className="size-3.5 shrink-0" /> : <Clock className="size-3.5 shrink-0" />}{item.value}</dd></div>)}
                </dl>
                <p className="text-muted-foreground">DNS verification proves ownership and checks the address records. It does not confirm that HTTPS or the website is working.</p>
                {state.isError && <p role="alert" className="text-destructive">Could not refresh domain status. Try Check DNS again.</p>}
                {visibleDnsRecords.length ? <div className="min-w-0 space-y-4">
                  <section><h3 className="font-medium">Website address records</h3><p className="text-muted-foreground">Add this to fallback.pelluxai.com using CNAME (or ALIAS with a blank Host for the root if your provider asks). Remove any old A records for these names. Usually active within 1–2 minutes. Only if your provider can't do CNAME at the root, use an A record to 104.21.88.86 — this fails on providers whose DNS runs on Cloudflare, such as Porkbun.</p><DomainRecordList records={visibleDnsRecords.filter(record => record.type !== "TXT").map(record => record.type === "CNAME" && record.name === apex ? { ...record, type: "CNAME (or ALIAS)" } : record)} /></section>
                  <section><h3 className="font-medium">Project ownership records</h3><p className="text-muted-foreground">The _pelluxai TXT values link this domain to your project. Keep them after verification.</p><DomainRecordList records={visibleDnsRecords.filter(record => record.type === "TXT")} /></section>
                </div> : <>
                <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 gap-y-1 font-mono">
                  <span className="text-muted-foreground">Type</span>
                  <span className="text-muted-foreground">Name</span>
                  <span className="text-muted-foreground">Value</span>
                  <span>{host === "@" ? "CNAME (or ALIAS)" : "CNAME"}</span>
                  <CopyCell value={host} />
                  <CopyCell value={target} />
                </div>
                {host === "@" && (
                  <p className="text-muted-foreground">Root domains: use ALIAS/ANAME or CNAME flattening. If your provider doesn't support it, use a subdomain like app or www.</p>
                )}
                </>}
                {hosting && <section className="min-w-0 space-y-2 border-t border-border pt-3"><h3 className="font-medium">SSL verification records</h3><p className="text-muted-foreground">Add any records below exactly as supplied. Certificate activation and hostname routing are separate checks.</p><DomainRecordList records={hosting.records} />{hosting.errors.map(error => <p key={error} role="alert" className="break-words text-destructive">{error}</p>)}
                  {companionHosting && <div className="min-w-0 space-y-2 border-t border-border pt-2"><p className="font-medium">{companionHosting.hostname} — certificate {companionHosting.sslStatus === "active" ? "active" : companionHosting.sslStatus}</p><DomainRecordList records={companionHosting.records} />{companionHosting.errors.map(error => <p key={error} role="alert" className="break-words text-destructive">{error}</p>)}</div>}
                  {companionNote && <p className="break-words text-muted-foreground" data-companion-note="">{companionNote}</p>}
                </section>}
                <details className="border-t border-border pt-3">
                  <summary className="cursor-pointer font-medium">DNS provider setup & troubleshooting</summary>
                  <div className="space-y-3 pt-3 text-muted-foreground">
                    <p>Add or update records where your domain's current nameservers are managed. Changes in an old DNS provider will not take effect.</p>
                    <p><span className="font-medium text-foreground">Porkbun:</span> open Domain Management → DNS. Add a CNAME (or ALIAS at the root) to fallback.pelluxai.com using @ or a blank Host for the root domain and www for its www address. For TXT records, use the part before your domain, such as _pelluxai or _pelluxai.www.</p>
                    <p><span className="font-medium text-foreground">Cloudflare DNS:</span> use the Name and Value shown above. Use DNS only (grey cloud) on the CNAME records. Error 1000 "DNS points to prohibited IP" means an A record points at a Cloudflare address — replace it with the CNAME.</p>
                    <p><span className="font-medium text-foreground">Conflicting records:</span> remove outdated A, AAAA or CNAME records for the same website host only when replacing them with the displayed target. Do not delete managed fallback-origin records; those require the platform administrator.</p>
                    <p><span className="font-medium text-foreground">Values:</span> use an IP address or hostname, without https:// or a trailing slash. The fallback.pelluxai.com target shown above is the working one for Pellux AI hosting.</p>
                    <p><span className="font-medium text-foreground">SSL pending:</span> add the supplied SSL verification records and check again. If routing errors remain, contact the Pellux AI administrator; DNS verified alone does not mean the domain is ready.</p>
                  </div>
                </details>
                <p className="text-muted-foreground">Keep your email records unchanged.</p>
                {!live && <p className="text-muted-foreground">The project must be published to show on this domain.</p>}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => verify.mutate()} disabled={publishingDomain || saveDomain.isPending || verify.isPending}>
                    {verify.isPending && <Loader2 className="size-4 animate-spin" />}Check DNS
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => { if (window.confirm(`Disconnect ${saved} from this project? Visitors will no longer reach it at this address.`)) { setDomain(""); saveDomain.mutate(null); } }} disabled={publishingDomain || verify.isPending || saveDomain.isPending}>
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
