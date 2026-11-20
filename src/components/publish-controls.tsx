import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Globe, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getPublishState, publishProject, unpublishProject } from "@/lib/project-build.functions";
import { SITE_URL } from "@/lib/site";

function toSlug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "my-app";
}

/** Publish / Republish / Unpublish panel for Project Settings → General. */
export function PublishControls({ projectId, projectName }: { projectId: string; projectName: string }) {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["publish-state", projectId], queryFn: () => getPublishState({ data: { projectId } }) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["publish-state", projectId] });
  const live = Boolean(state.data?.isPublished);
  const slug = state.data?.slug ?? toSlug(projectName);
  const url = `${SITE_URL}/p/${slug}`;

  const publish = useMutation({
    mutationFn: () => publishProject({ data: { projectId, slug } }),
    onSuccess: async () => { toast.success(live ? "Republished — your live site is updated" : "Your project is live"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not publish."),
  });
  const unpublish = useMutation({
    mutationFn: () => unpublishProject({ data: { projectId } }),
    onSuccess: async () => { toast.success("Project is private again"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not unpublish."),
  });
  const when = state.data?.publishedAt ? new Date(state.data.publishedAt).toLocaleString() : null;

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-medium"><Globe className="size-4" /> Publish</span>
        <span className={"flex items-center gap-1.5 text-xs " + (live ? "text-primary" : "text-muted-foreground")}>
          <span className={"size-2 rounded-full " + (live ? "bg-primary" : "bg-muted-foreground")} aria-hidden />
          {live ? "Live" : "Not published"}
        </span>
      </div>
      {live && (
        <div className="flex items-center gap-1 rounded-md bg-muted/50 p-2 text-xs">
          <a href={url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-primary underline">{url.replace("https://", "")}</a>
          <Button size="icon" variant="ghost" className="size-7" aria-label="Copy link" onClick={() => { void navigator.clipboard.writeText(url); toast.success("Link copied"); }}><Copy className="size-3.5" /></Button>
          <Button size="icon" variant="ghost" className="size-7" aria-label="Open live site" asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5" /></a></Button>
        </div>
      )}
      {live && when && <p className="text-xs text-muted-foreground">Last published {when}</p>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => publish.mutate()} disabled={publish.isPending || state.isLoading}>
          {publish.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          {live ? "Republish" : "Publish"}
        </Button>
        {live && (
          <Button size="sm" variant="outline" onClick={() => unpublish.mutate()} disabled={unpublish.isPending}>
            {unpublish.isPending && <Loader2 className="size-4 animate-spin" />}Unpublish
          </Button>
        )}
      </div>
    </div>
  );
}
