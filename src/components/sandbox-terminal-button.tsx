import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, Square, SquareTerminal } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { RUNTIME_PROFILE_OPTIONS, getProjectSandbox, getSandboxStatus, runSandboxCommand, startProjectSandbox, stopProjectSandbox } from "@/lib/sandbox.functions";

type Line = { cmd: string; out: string; code: number | null };

/** Live container for the project: start it, run shell commands, open its preview. */
export function SandboxTerminalButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<(typeof RUNTIME_PROFILE_OPTIONS)[number]["id"]>("node");
  const [cmd, setCmd] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [history, setHistory] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const end = useRef<HTMLDivElement>(null);
  const status = useQuery({ queryKey: ["sandbox-status"], queryFn: () => getSandboxStatus(), enabled: open });
  const box = useQuery({ queryKey: ["sandbox", projectId], queryFn: () => getProjectSandbox({ data: { projectId } }), enabled: open, refetchInterval: open ? 15_000 : false });
  const refresh = () => qc.invalidateQueries({ queryKey: ["sandbox", projectId] });
  const start = useMutation({
    mutationFn: () => startProjectSandbox({ data: { projectId, profile } }),
    onSuccess: async (r: any) => { if (r?.ok === false) toast.error(r.error); else toast.success("Container started"); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start"),
  });
  const stop = useMutation({
    mutationFn: () => stopProjectSandbox({ data: { sandboxId: box.data!.id } }),
    onSuccess: async () => { toast("Container stopped"); await refresh(); },
  });
  const run = useMutation({
    mutationFn: (command: string) => runSandboxCommand({ data: { sandboxId: box.data!.id, command } }),
    onSuccess: (r, command) => {
      setLines((l) => [...l, r.ok ? { cmd: command, out: r.output, code: r.exitCode } : { cmd: command, out: r.error, code: 1 }]);
      setTimeout(() => end.current?.scrollIntoView({ block: "end" }), 30);
    },
  });
  const running = box.data?.status === "running";
  const submit = () => {
    const c = cmd.trim();
    if (!c || run.isPending) return;
    if (c === "clear") { setLines([]); setCmd(""); return; }
    setHistory((h) => [c, ...h].slice(0, 50)); setHi(-1); setCmd(""); run.mutate(c);
  };
  const configured = (status.data as any)?.configured ?? true;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><SquareTerminal className="h-4 w-4" /> Terminal</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Terminal</DialogTitle>
          <DialogDescription>Run your project in a private cloud container and type shell commands like npm install.</DialogDescription>
        </DialogHeader>
        {!configured && <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">No code-running service is set up yet. Add one in Admin → Providers & Connectors.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {!running ? (
            <>
              <select className="rounded-md border border-input bg-background px-2 py-1.5 text-sm" value={profile} onChange={(e) => setProfile(e.target.value as typeof profile)}>
                {RUNTIME_PROFILE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              <Button size="sm" onClick={() => start.mutate()} disabled={start.isPending || box.isLoading}>
                {start.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Start container
              </Button>
              {box.data?.status === "failed" && <span className="text-xs text-destructive">{box.data.error ?? "Last start failed"}</span>}
            </>
          ) : (
            <>
              <span className="text-xs text-primary">● Running on {box.data?.provider}</span>
              {box.data?.preview_url && (
                <Button size="sm" variant="ghost" asChild><a href={box.data.preview_url} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Open app</a></Button>
              )}
              <Button size="sm" variant="outline" className="ml-auto" onClick={() => stop.mutate()} disabled={stop.isPending}><Square className="h-3.5 w-3.5" /> Stop</Button>
            </>
          )}
        </div>
        <div className="h-80 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
          {lines.length === 0 && <p className="text-muted-foreground">{running ? "Type a command below, e.g. ls -la or npm install" : "Start the container to use the terminal."}</p>}
          {lines.map((l, i) => (
            <div key={i} className="mb-2">
              <div className="text-primary">$ {l.cmd}</div>
              <pre className="whitespace-pre-wrap break-all text-foreground">{l.out}</pre>
              {l.code !== null && l.code !== 0 && <div className="text-destructive">exit {l.code}</div>}
            </div>
          ))}
          {run.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <div ref={end} />
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <Input className="font-mono text-xs" placeholder={running ? "$ command" : "Container not running"} disabled={!running} value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" && history.length) { e.preventDefault(); const n = Math.min(hi + 1, history.length - 1); setHi(n); setCmd(history[n]!); }
              if (e.key === "ArrowDown") { e.preventDefault(); const n = hi - 1; setHi(n); setCmd(n < 0 ? "" : history[n]!); }
            }} />
          <Button type="submit" size="sm" disabled={!running || run.isPending}>Run</Button>
        </form>
        <p className="text-xs text-muted-foreground">Each command runs in the project folder and can take up to about 45 seconds. Containers stop by themselves after 10 minutes.</p>
      </DialogContent>
    </Dialog>
  );
}
