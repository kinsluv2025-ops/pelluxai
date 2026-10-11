import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Github, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { pushProjectToGithub } from "@/lib/github.functions";

type Linked = { url: string; editUrl: string; repo: string };

export function GithubExportDialog({ projectId, projectName }: { projectId: string; projectName: string }) {
  const storageKey = `pellux-github-${projectId}`;
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const [linked, setLinked] = useState<Linked | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const value = JSON.parse(raw) as Linked;
      setLinked(value);
      setRepo(value.repo);
    } else {
      setRepo(projectName.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "pellux-project");
    }
  }, [storageKey, projectName]);

  const push = useMutation({
    mutationFn: () => pushProjectToGithub({ data: { projectId, token, repo, isPrivate } }),
    onSuccess: (res) => {
      const value = { url: res.url, editUrl: res.editUrl, repo };
      localStorage.setItem(storageKey, JSON.stringify(value));
      setLinked(value);
      setToken("");
      toast.success(`Sent ${res.fileCount} files to GitHub`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "GitHub upload failed."),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Github className="size-3.5" /> GitHub
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect to GitHub</DialogTitle>
          <DialogDescription>
            Send this project's files to your GitHub repository, then edit them on GitHub.
          </DialogDescription>
        </DialogHeader>

        {linked && (
          <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-muted/40 p-3">
            <Button size="sm" variant="outline" asChild>
              <a href={linked.url} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3.5" /> Open on GitHub
              </a>
            </Button>
            <Button size="sm" asChild>
              <a href={linked.editUrl} target="_blank" rel="noreferrer">
                <Pencil className="size-3.5" /> Edit on GitHub
              </a>
            </Button>
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            push.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="gh-token">GitHub access token</Label>
            <Input
              id="gh-token"
              type="password"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="ghp_…"
            />
            <p className="text-xs text-muted-foreground">
              Create one at{" "}
              <a className="underline" href="https://github.com/settings/tokens/new?scopes=repo&description=Pellux%20AI" target="_blank" rel="noreferrer">
                github.com/settings/tokens
              </a>{" "}
              with "repo" access. It's used once and never saved.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gh-repo">Repository name</Label>
            <Input id="gh-repo" required value={repo} onChange={(e) => setRepo(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
            Private repository (only for new repositories)
          </label>
          <Button type="submit" className="w-full" disabled={push.isPending}>
            {push.isPending ? <Loader2 className="size-4 animate-spin" /> : <Github className="size-4" />}
            {linked ? "Send latest changes" : "Connect and send files"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
