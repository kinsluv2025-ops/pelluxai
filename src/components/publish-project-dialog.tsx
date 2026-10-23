import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Globe, Loader2 } from "lucide-react";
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
import { getPublishState, publishProject, unpublishProject } from "@/lib/project-build.functions";
import { SITE_URL } from "@/lib/site";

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
  useEffect(() => {
    if (state.data) setSlug(state.data.slug ?? toSlug(projectName));
  }, [state.data, projectName]);

  const live = state.data?.isPublished;
  const url = `${SITE_URL}/p/${state.data?.slug ?? slug}`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["publish-state", projectId] });

  const publish = useMutation({
    mutationFn: () => publishProject({ data: { projectId, slug } }),
    onSuccess: async () => {
      toast.success("Your project is live");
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

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant={live ? "outline" : "default"}>
          <Globe className="size-3.5" /> {live ? "Live" : "Publish"}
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
            Link name
            <div className="mt-1 flex items-center gap-1">
              <span className="text-xs text-muted-foreground">{SITE_URL.replace("https://", "")}/p/</span>
              <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} aria-label="Link name" />
            </div>
          </label>
          {live && (
            <div className="flex items-center gap-2 rounded-md border border-border p-2 text-xs">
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
                <Copy className="size-3.5" /> Copy link
              </Button>
            </div>
          )}
          <div className="flex gap-2">
            <Button onClick={() => publish.mutate()} disabled={publish.isPending || slug.length < 2}>
              {publish.isPending && <Loader2 className="size-4 animate-spin" />}
              {live ? "Update" : "Publish"}
            </Button>
            {live && (
              <Button variant="outline" onClick={() => unpublish.mutate()} disabled={unpublish.isPending}>
                Unpublish
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
