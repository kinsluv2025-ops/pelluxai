import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Github, Loader2, LogOut, Pencil } from "lucide-react";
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
import {
  disconnectGithub,
  getGithubStatus,
  listGithubRepos,
  pushProjectToGithub,
  startGithubConnect,
} from "@/lib/github.functions";

type Linked = { url: string; editUrl: string; repo: string };

export function GithubExportDialog({ projectId, projectName }: { projectId: string; projectName: string }) {
  const storageKey = `pellux-github-${projectId}`;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [repo, setRepo] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);
  const [linked, setLinked] = useState<Linked | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [token, setToken] = useState("");

  const status = useQuery({ queryKey: ["github", "status"], queryFn: () => getGithubStatus(), enabled: open });
  const repos = useQuery({
    queryKey: ["github", "repos"],
    queryFn: () => listGithubRepos(),
    enabled: open && Boolean(status.data?.connected),
  });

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

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.origin !== window.location.origin) return;
      const d = e.data as { type?: string; message?: string };
      if (d?.type === "pellux-github-connected") {
        setConnecting(false);
        toast.success(d.message ?? "GitHub connected");
        void qc.invalidateQueries({ queryKey: ["github"] });
      } else if (d?.type === "pellux-github-failed") {
        setConnecting(false);
        toast.error(d.message ?? "GitHub connection failed");
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [qc]);

  async function connect() {
    const popup = window.open("about:blank", "pellux-github", "width=620,height=760");
    setConnecting(true);
    try {
      const { url } = await startGithubConnect({ data: { origin: window.location.origin } });
      if (popup) popup.location.href = url;
      else window.location.href = url;
    } catch (e) {
      popup?.close();
      setConnecting(false);
      toast.error(e instanceof Error ? e.message : "Could not start GitHub connect.");
    }
  }

  const disconnect = useMutation({
    mutationFn: () => disconnectGithub(),
    onSuccess: () => {
      toast.success("GitHub disconnected");
      void qc.invalidateQueries({ queryKey: ["github"] });
    },
  });

  const push = useMutation({
    mutationFn: () =>
      pushProjectToGithub({ data: { projectId, repo, isPrivate, token: token.trim() || undefined } }),
    onSuccess: (res) => {
      const value = { url: res.url, editUrl: res.editUrl, repo };
      localStorage.setItem(storageKey, JSON.stringify(value));
      setLinked(value);
      toast.success(`Sent ${res.fileCount} files to GitHub`);
      void qc.invalidateQueries({ queryKey: ["github", "repos"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "GitHub upload failed."),
  });

  const s = status.data;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="outline" aria-label="GitHub" title="GitHub">
          <Github className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect to GitHub</DialogTitle>
          <DialogDescription>Send this project's files to your GitHub repository, then edit them on GitHub.</DialogDescription>
        </DialogHeader>

        {status.isLoading && <Loader2 className="mx-auto size-5 animate-spin" />}

        {s && !s.available && (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
            GitHub connect isn't switched on yet. The site admin needs to add the GitHub keys in Admin → Providers.
          </p>
        )}

        {s?.available && !s.connected && (
          <Button className="w-full" onClick={connect} disabled={connecting}>
            {connecting ? <Loader2 className="size-4 animate-spin" /> : <Github className="size-4" />}
            Connect GitHub account
          </Button>
        )}

        {s && (
          <>
            {s.connected && <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 p-2 text-sm">
              {s.avatarUrl && <img src={s.avatarUrl} alt="" className="size-6 rounded-full" />}
              <span className="flex-1">
                Connected as <strong>{s.login}</strong>
              </span>
              <Button size="sm" variant="ghost" onClick={() => disconnect.mutate()} disabled={disconnect.isPending}>
                <LogOut className="size-3.5" /> Disconnect
              </Button>
            </div>}

            {linked && (
              <div className="flex flex-wrap gap-2">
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
                <Label htmlFor="gh-repo">Repository</Label>
                <Input id="gh-repo" list="gh-repos" required value={repo} onChange={(e) => setRepo(e.target.value)} />
                <datalist id="gh-repos">
                  {(repos.data ?? []).map((r) => (
                    <option key={r.fullName} value={r.name}>
                      {r.private ? "Private" : "Public"}
                    </option>
                  ))}
                </datalist>
                <p className="text-xs text-muted-foreground">Pick one of your repositories or type a new name to create it.</p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                Private repository (only for new repositories)
              </label>
              <TokenField value={token} onChange={setToken} />
              {push.error && (
                <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
                  {push.error instanceof Error ? push.error.message : "GitHub upload failed."}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={push.isPending}>
                {push.isPending ? <Loader2 className="size-4 animate-spin" /> : <Github className="size-4" />}
                {linked ? "Push latest changes" : "Push to GitHub"}
              </Button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TokenField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(Boolean(value));
  if (!show) {
    return (
      <button type="button" className="text-xs text-primary underline" onClick={() => setShow(true)}>
        Use a personal access token instead
      </button>
    );
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor="gh-token">Personal access token (optional)</Label>
      <Input
        id="gh-token"
        type="password"
        autoComplete="off"
        placeholder="ghp_... or github_pat_..."
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p className="text-xs text-muted-foreground">
        Used once for this push and never saved. Create one at{" "}
        <a
          className="underline"
          href="https://github.com/settings/tokens/new?scopes=repo&description=Pellux%20AI"
          target="_blank"
          rel="noreferrer"
        >
          github.com/settings/tokens
        </a>{" "}
        with the "repo" permission.
      </p>
    </div>
  );
}
