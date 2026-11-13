import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Hammer, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getProject, saveProjectFile } from "@/lib/app.functions";
import { getPublishState } from "@/lib/project-build.functions";
import { compileProject } from "@/lib/browser-compiler";
import { detectBuildProject } from "@/lib/project-build-detect";
import { databaseInfo, formatBytes, securityScan, seoChecks, seoFixes, storageStats, type SecurityIssue } from "@/lib/project-health";

function useFiles(projectId: string) {
  return useQuery({ queryKey: ["project", projectId], queryFn: () => getProject({ data: { id: projectId } }) });
}

function Row({ ok, label, detail }: { ok: boolean; label: string; detail?: string | undefined }) {
  return (
    <li className="flex items-center justify-between gap-2 py-1 text-xs">
      <span className="flex items-center gap-1.5">
        {ok ? <CheckCircle2 className="size-3.5 text-primary" /> : <XCircle className="size-3.5 text-destructive" />}
        {label}
      </span>
      {detail && <span className="text-muted-foreground">{detail}</span>}
    </li>
  );
}

export function BuildPanel({ projectId }: { projectId: string }) {
  const q = useFiles(projectId);
  const [result, setResult] = useState<{ ok: boolean; message: string; ms: number } | null>(null);
  const run = () => {
    const files = q.data?.files ?? [];
    const t = performance.now();
    const kind = detectBuildProject(files);
    if (!kind) {
      setResult({ ok: files.some((f) => f.path === "index.html"), message: files.some((f) => f.path === "index.html") ? "Static site — ready, no build needed." : "No index.html found.", ms: 0 });
      return;
    }
    const r = compileProject(files);
    setResult({ ok: "html" in r, message: "html" in r ? `${kind} project built successfully.` : r.error, ms: Math.round(performance.now() - t) });
  };
  return (
    <div className="space-y-3 pt-3 text-sm">
      <p className="text-xs text-muted-foreground">Build your project to check it compiles before you publish.</p>
      <Button size="sm" onClick={run} disabled={q.isLoading}><Hammer className="size-4" /> Build now</Button>
      {result && (
        <div className={`rounded-md border p-3 text-xs ${result.ok ? "border-primary/40" : "border-destructive/50"}`}>
          <p className="font-medium">{result.ok ? "Build succeeded" : "Build failed"}{result.ms ? ` · ${result.ms} ms` : ""}</p>
          <pre className="mt-1 whitespace-pre-wrap text-muted-foreground">{result.message}</pre>
        </div>
      )}
    </div>
  );
}

export function SeoPanel({ projectId }: { projectId: string }) {
  const q = useFiles(projectId);
  const pub = useQuery({ queryKey: ["publish-state", projectId], queryFn: () => getPublishState({ data: { projectId } }) });
  const qc = useQueryClient();
  const files = q.data?.files ?? [];
  const checks = seoChecks(files);
  const passed = checks.filter((c) => c.ok).length;
  const fix = useMutation({
    mutationFn: async () => {
      const p = q.data?.project;
      const fixes = seoFixes(files, p?.name ?? "My app", p?.description ?? "", pub.data?.slug ?? null);
      for (const f of fixes) await saveProjectFile({ data: { projectId, path: f.path, content: f.content } });
      return fixes.length;
    },
    onSuccess: async (n) => { toast.success(`Updated ${n} file${n === 1 ? "" : "s"}`); await qc.invalidateQueries({ queryKey: ["project", projectId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not fix."),
  });
  return (
    <div className="space-y-3 pt-3">
      <p className="text-xs text-muted-foreground">Help Google and AI search tools (ChatGPT, Perplexity, Gemini) find and describe your app.</p>
      <p className="text-sm font-medium">Score: {passed}/{checks.length}</p>
      <ul className="divide-y divide-border">{checks.map((c) => <Row key={c.id} ok={c.ok} label={c.label} />)}</ul>
      <Button size="sm" onClick={() => fix.mutate()} disabled={fix.isPending || passed === checks.length || q.isLoading}>
        {fix.isPending && <Loader2 className="size-4 animate-spin" />}{passed === checks.length ? "All good" : "Fix all automatically"}
      </Button>
    </div>
  );
}

export function StoragePanel({ projectId }: { projectId: string }) {
  const q = useFiles(projectId);
  const s = storageStats(q.data?.files ?? []);
  const LIMIT = 10 * 1048576;
  return (
    <div className="space-y-3 pt-3 text-xs">
      <div className="flex justify-between text-sm"><span>{s.count} files</span><span>{formatBytes(s.total)} of {formatBytes(LIMIT)}</span></div>
      <div className="h-2 overflow-hidden rounded bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (s.total / LIMIT) * 100)}%` }} /></div>
      <p className="font-medium">By type</p>
      <ul className="grid grid-cols-2 gap-1">{Object.entries(s.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between rounded border border-border px-2 py-1"><span>.{k}</span><span className="text-muted-foreground">{formatBytes(v)}</span></li>)}</ul>
      <p className="font-medium">Largest files</p>
      <ul>{s.largest.map((f) => <li key={f.path} className="flex justify-between gap-2 py-0.5"><span className="truncate">{f.path}</span><span className="text-muted-foreground">{formatBytes(f.bytes)}</span></li>)}</ul>
    </div>
  );
}

export function DatabasePanel({ projectId }: { projectId: string }) {
  const q = useFiles(projectId);
  const d = databaseInfo(q.data?.files ?? []);
  return (
    <div className="space-y-3 pt-3 text-xs">
      <p className="text-muted-foreground">What cloud services and data this project uses. Connect your own backend in the Supabase tab.</p>
      <ul className="divide-y divide-border">
        <Row ok={d.usesSupabase} label="Database client" detail={d.usesSupabase ? "Found" : "Not used"} />
        <Row ok={d.usesPelluxAuth} label="Pellux Cloud sign-in" detail={d.usesPelluxAuth ? "Connected" : "Not used"} />
        <Row ok={d.migrations > 0} label="Database setup files" detail={String(d.migrations)} />
        <Row ok={d.functions > 0} label="Cloud functions" detail={String(d.functions)} />
      </ul>
      <p className="font-medium">Tables used ({d.tables.length})</p>
      {d.tables.length ? <div className="flex flex-wrap gap-1">{d.tables.map((t) => <span key={t} className="rounded bg-muted px-2 py-0.5 font-mono">{t}</span>)}</div> : <p className="text-muted-foreground">No tables found.</p>}
    </div>
  );
}

export function SecurityPanel({ projectId }: { projectId: string }) {
  const q = useFiles(projectId);
  const [issues, setIssues] = useState<SecurityIssue[] | null>(null);
  const [deep, setDeep] = useState(false);
  const scan = (d: boolean) => { setDeep(d); setIssues(securityScan(q.data?.files ?? [], d)); };
  return (
    <div className="space-y-3 pt-3 text-xs">
      <p className="text-muted-foreground">Quick scan finds leaked secret keys. Deep scan also checks risky code and insecure links.</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => scan(false)} disabled={q.isLoading}><ShieldCheck className="size-4" /> Quick scan</Button>
        <Button size="sm" onClick={() => scan(true)} disabled={q.isLoading}><ShieldCheck className="size-4" /> Deep security scan</Button>
      </div>
      {issues && (issues.length === 0 ? (
        <p className="flex items-center gap-1.5 text-primary"><CheckCircle2 className="size-4" /> No issues found ({deep ? "deep" : "quick"} scan).</p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {issues.map((i, n) => (
            <li key={n} className="flex items-start gap-1.5 rounded border border-border p-2">
              <AlertTriangle className={`mt-0.5 size-3.5 shrink-0 ${i.severity === "high" ? "text-destructive" : "text-muted-foreground"}`} />
              <span><b className="uppercase">{i.severity}</b> · {i.label}<br /><span className="font-mono text-muted-foreground">{i.path}:{i.line}</span></span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

export const PELLUX_DB_TAG = (projectId: string) =>
  `<script src="https://pelluxai.com/pellux-auth.js" data-project="${projectId}"></script>`;

export function linkPelluxCloud(html: string, projectId: string) {
  if (html.includes("pellux-auth.js")) return html;
  const tag = PELLUX_DB_TAG(projectId);
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tag}\n</head>`) : `${tag}\n${html}`;
}

export function DatabaseStatus({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const q = useFiles(projectId);
  const files = q.data?.files ?? [];
  const d = databaseInfo(files);
  const connected = d.usesPelluxAuth;
  const connect = useMutation({
    mutationFn: async () => {
      const index = files.find((f) => f.path === "index.html");
      if (!index) throw new Error("Couldn't connect: this project has no main page (index.html) yet. Add one, then try again.");
      await saveProjectFile({ data: { projectId, path: "index.html", content: linkPelluxCloud(index.content, projectId) } });
    },
    onSuccess: async () => {
      toast.success("Pellux Cloud connected");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not connect."),
  });
  const failed = connect.error instanceof Error ? connect.error.message : connect.isError ? "Could not connect." : null;
  return (
    <div className="space-y-3 rounded-md border border-border p-3 pt-3 text-xs">
      <div className="flex items-center justify-between text-sm font-medium">
        <span>Pellux Cloud database</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${connected ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
          {q.isLoading ? "Checking…" : connected ? "Connected" : "Disconnected"}
        </span>
      </div>
      <ul className="divide-y divide-border">
        <Row ok={d.usesPelluxAuth} label="Accounts & sign-in" detail={d.usesPelluxAuth ? "Linked" : "Not linked"} />
        <Row ok={d.usesSupabase} label="Own Supabase client" detail={d.usesSupabase ? "Found" : "Not used"} />
        <Row ok={d.tables.length > 0} label="Tables used" detail={String(d.tables.length)} />
      </ul>
      <p className="text-muted-foreground">Project ID: <span className="font-mono">{`PLX-PROJECT-${projectId.slice(0, 8).toUpperCase()}`}</span></p>
      {!d.usesPelluxAuth && (
        <Button size="sm" onClick={() => connect.mutate()} disabled={connect.isPending || q.isLoading}>
          {connect.isPending && <Loader2 className="size-4 animate-spin" />} Connect Pellux Cloud
        </Button>
      )}
      {failed && !connected && <p role="alert" className="text-destructive">{failed}</p>}
    </div>
  );
}
