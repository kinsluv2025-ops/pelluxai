import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  getPublishState,
  publishProject,
  setProjectDomain,
  unpublishProject,
  verifyProjectDomain,
} from "@/lib/project-build.functions";
import { PUBLISH_DOMAIN, PUBLISH_DOMAIN_LIVE, hasOwnAddress, projectPageUrl, publishedAppUrl } from "@/lib/site";

function toSlug(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "my-app"
  );
}

export function PublishProjectDialog({ projectId, projectName }: { projectId: string; projectName: string }) {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["publish-state", projectId],
    queryFn: () => getPublishState({ data: { projectId } }),
  });
  const [slug, setSlug] = useState("");
  const [domain, setDomain] = useState("");
  useEffect(() => {
    if (state.data) {
      setSlug(state.data.slug ?? toSlug(projectName));
      setDomain(state.data.customDomain ?? "");
    }
  }, [state.data, projectName]);

  const live = state.data?.isPublished;
  const shownSlug = state.data?.slug ?? slug;
  const url = publishedAppUrl(shownSlug);
  // The other address for the same project; shown only once pelluxai.app is switched on.
  const fallbackUrl = PUBLISH_DOMAIN_LIVE && hasOwnAddress(shownSlug) ? projectPageUrl(shownSlug) : null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["publish-state", projectId] });

  const publish = useMutation({
    mutationFn: () => publishProject({ data: { projectId, slug } }),
    onSuccess: async () => {
      toast.success(live ? "Your live site is updated" : "Your project is live");
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not publish."),
  });
  const unpublish = useMutation({
    mutationFn: () => unpublishProject({ data: { projectId } }),
    onSuccess: async () => {
      toast.success("Project is private again");
      await refresh();
    },
  });

  const saveDomain = useMutation({
    mutationFn: (value: string | null) => setProjectDomain({ data: { projectId, domain: value } }),
    onSuccess: async (_r, value) => {
      toast.success(value ? "Domain saved. Now add the DNS record below." : "Domain removed");
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the domain."),
  });
  const verify = useMutation({
    mutationFn: () => verifyProjectDomain({ data: { projectId } }),
    onSuccess: async (r) => {
      if (r.verified) toast.success("Domain connected");
      else toast.error("DNS is not pointing to Pellux yet. It can take up to 24 hours.");
      await refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not check the domain."),
  });
  const savedDomain = state.data?.customDomain ?? null;
  const sub = savedDomain && savedDomain.split(".").length > 2 ? savedDomain.split(".")[0] : "@";

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="icon" variant={live ? "outline" : "default"} aria-label={live ? "Live" : "Publish"} title={live ? "Live" : "Publish"}>
          <Globe className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Publish project</DialogTitle>
          <DialogDescription>
            {live ? "Your project is live. Anyone with the link can open it." : "Put your project on a public link."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-xs text-muted-foreground">
            Website address
            <div className="mt-1 flex items-center overflow-hidden rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring">
              <span className="pl-3 text-xs text-muted-foreground">{PUBLISH_DOMAIN_LIVE ? "https://" : `${PUBLISH_DOMAIN}/p/`}</span>
              <input
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                aria-label="Website address"
                className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-foreground outline-none"
              />
              {PUBLISH_DOMAIN_LIVE && <span className="pr-3 text-xs text-muted-foreground">.{PUBLISH_DOMAIN}</span>}
            </div>
            {PUBLISH_DOMAIN_LIVE && slug.length >= 2 && !hasOwnAddress(slug) && (
              <span className="mt-1 block">This name can't be its own address, so the project opens at {PUBLISH_DOMAIN}/p/{slug}.</span>
            )}
          </label>
          {live && (
            <div className="space-y-1">
            <div className="flex items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-2 text-xs">
              <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden />
              <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-primary underline">
                {url}
              </a>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(url);
                  toast.success("Link copied");
                }}
              >
                <Copy className="size-3.5" /> Copy
              </Button>
              <Button size="sm" variant="ghost" asChild>
                <a href={url} target="_blank" rel="noreferrer">Visit</a>
              </Button>
            </div>
            {fallbackUrl && (
              <p className="text-[11px] text-muted-foreground">
                Also works at <a href={fallbackUrl} target="_blank" rel="noreferrer" className="underline">{fallbackUrl.replace("https://", "")}</a>
              </p>
            )}
            </div>
          )}
          <div className="flex gap-2">
            <Button onClick={() => publish.mutate()} disabled={publish.isPending || state.isLoading || state.isError || slug.length < 2}>
              {publish.isPending && <Loader2 className="size-4 animate-spin" />}
              {live ? "Update" : "Publish"}
            </Button>
            {live && (
              <Button variant="outline" onClick={() => unpublish.mutate()} disabled={unpublish.isPending}>
                Unpublish
              </Button>
            )}
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <p className="text-sm font-medium">Custom domain</p>
            <p className="text-xs text-muted-foreground">Show this project on your own address, like app.yoursite.com.</p>
            <div className="flex gap-2">
              <Input
                value={domain}
                placeholder="app.yoursite.com"
                onChange={(e) => setDomain(e.target.value.toLowerCase().trim())}
                aria-label="Custom domain"
              />
              <Button size="sm" onClick={() => saveDomain.mutate(domain || null)} disabled={saveDomain.isPending || domain === (savedDomain ?? "")}>
                {saveDomain.isPending && <Loader2 className="size-4 animate-spin" />}Save
              </Button>
            </div>
            {savedDomain && (
              <div className="space-y-2 rounded-md border border-border p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <a href={`https://${savedDomain}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 break-all font-medium text-primary underline-offset-2 hover:underline">{savedDomain}<ExternalLink className="size-3 shrink-0" /></a>
                  <span className={state.data?.domainVerified ? "text-primary" : "text-muted-foreground"}>
                    {state.data?.domainVerified ? "Connected" : "Waiting for DNS"}
                  </span>
                </div>
                <p className="text-muted-foreground">At your domain provider, add this record:</p>
                <div className="grid grid-cols-3 gap-1 font-mono">
                  <span className="text-muted-foreground">Type</span>
                  <span className="text-muted-foreground">Name</span>
                  <span className="text-muted-foreground">Value</span>
                  <span>CNAME</span>
                  <span>{sub}</span>
                  <span>pelluxai.com</span>
                </div>
                {sub === "@" && (
                  <p className="text-muted-foreground">Root domains: if CNAME is not allowed, use your provider's ALIAS/ANAME record, or use a subdomain like app.</p>
                )}
                <p className="text-muted-foreground">The project must be published to show on the domain.</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => verify.mutate()} disabled={verify.isPending}>
                    {verify.isPending && <Loader2 className="size-4 animate-spin" />}Check DNS
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => saveDomain.mutate(null)} disabled={saveDomain.isPending}>
                    Remove
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
