import { useEffect, useState } from "react";
import { Brain, CheckCircle2, ChevronDown, Clock, Coins, FileCode2, FileText, GitCommit, ListTree, Loader2, Circle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { MessageActions } from "@/components/message-actions";

export type BuildStep = { label: string; status: "pending" | "running" | "done" | "error"; ms?: number; detail?: string };
export type BuildRun = {
  id: string;
  prompt: string;
  tier: "fast" | "deep";
  startedAt: number;
  steps: BuildStep[];
  creditsSpent?: number;
  balanceAfter?: number | null;
  files?: string[];
  notes?: string[];
  summary?: string;
  /** What the AI has written so far, while it is still building. */
  live?: string;
  /** Pictures attached to this request (kept only for this visit, to stay under storage limits). */
  images?: string[];
  pictureCount?: number;
};

/** Turn the raw streamed build reply into readable progress: summary text plus files being written. */
export function readLive(raw: string) {
  const files: string[] = [];
  let summary = "";
  let current = "";
  let section = "";
  for (const line of raw.split("\n")) {
    const m = line.match(/^=== (SUMMARY|NAME|DESCRIPTION|FILE:\s*(?:CREATE|UPDATE)\s+(.+?)|DELETE:\s*(.+?)|RENAME:\s*(.+?)|END FILE) ===\s*$/);
    if (m) {
      section = m[1]!.startsWith("FILE") ? "file" : m[1] === "SUMMARY" ? "summary" : m[1] === "END FILE" ? "" : "other";
      const path = m[2] || m[3] || m[4];
      if (path) { files.push(path.trim()); current = path.trim(); }
      if (m[1] === "END FILE") current = "";
      continue;
    }
    if (section === "summary") summary += (summary ? " " : "") + line.trim();
  }
  return { summary: summary.trim(), files, writing: current };
}

function LiveView({ raw }: { raw: string }) {
  const { summary, files, writing } = readLive(raw);
  const plain = !files.length && !summary ? raw.slice(-600) : "";
  return (
    <div className="mr-6 space-y-1.5 px-1 text-xs leading-relaxed" aria-live="polite">
      {(summary || plain) && (
        <p className="whitespace-pre-wrap text-foreground/90">{summary || plain}<span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-primary align-middle" /></p>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {files.map((f, i) => (
            <li key={i} className={cn("flex items-center gap-1 rounded-full border px-2 py-0.5", f === writing ? "border-primary bg-primary/10" : "border-border text-muted-foreground")}>
              {f === writing ? <Loader2 className="size-3 animate-spin text-primary" /> : <FileCode2 className="size-3" />}
              {f === writing ? "Writing " : ""}{f}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StepIcon({ s, i }: { s: BuildStep["status"]; i: number }) {
  if (s === "running") return <Loader2 className="size-3.5 animate-spin text-primary" />;
  if (s === "error") return <XCircle className="size-3.5 text-destructive" />;
  if (s === "pending") return <Circle className="size-3.5 text-muted-foreground" />;
  const Icon = [FileText, Brain, GitCommit][i] ?? CheckCircle2;
  return <Icon className="size-3.5 text-muted-foreground" />;
}

function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function RunCard({ r, onPreview, onRetry, projectId, ratings }: { r: BuildRun; onPreview?: (() => void) | undefined; onRetry?: ((prompt: string) => void) | undefined; latest: boolean; projectId: string; ratings?: Record<string, "up" | "down"> | undefined }) {
  const running = r.steps.some((s) => s.status === "running" || s.status === "pending") && !r.steps.some((s) => s.status === "error");
  const failed = r.steps.some((s) => s.status === "error");
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"timeline" | "changes">("timeline");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  const totalMs = running ? now - r.startedAt : r.steps.reduce((n, s) => n + (s.ms ?? 0), 0);
  return (
    <div className="space-y-2">
      {r.images?.length ? (
        <div className="ml-8 flex flex-wrap justify-end gap-1.5">
          {r.images.map((src, i) => (
            <a key={i} href={src} target="_blank" rel="noreferrer" className="block size-16 overflow-hidden rounded-lg border border-border">
              <img src={src} alt={`Attached picture ${i + 1}`} className="size-full object-cover" />
            </a>
          ))}
        </div>
      ) : r.pictureCount ? (
        <p className="ml-8 text-right text-[11px] text-muted-foreground">{r.pictureCount} picture(s) attached</p>
      ) : null}
      <p className="ml-8 rounded-2xl rounded-br-sm bg-primary/15 px-3 py-2 text-xs font-medium">{r.prompt}</p>
      {r.notes?.map((n, i) => (
        <p key={i} className="mr-6 whitespace-pre-wrap px-1 text-xs leading-relaxed text-foreground/90">{n}</p>
      ))}
      {running && r.live ? <LiveView raw={r.live} /> : null}
      {r.summary && !running && <p className="whitespace-pre-wrap px-1 text-xs leading-relaxed text-foreground/90">{r.summary}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          {running ? <Loader2 className="size-3 animate-spin text-primary" /> : <Clock className="size-3" />}
          {running ? "Working" : "Worked"} {fmt(totalMs)}
        </span>
        <span className="flex items-center gap-1"><Coins className="size-3" /> {r.creditsSpent ?? 0}</span>
        {failed && <span className="text-destructive">Failed</span>}
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-0.5 hover:text-foreground">
          Details <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} />
        </button>
        {onPreview && !running && <button type="button" onClick={onPreview} className="hover:text-foreground">Preview</button>}
      </div>
      {open && (
        <div className="text-xs">
          <div className="flex gap-1 px-1" role="tablist">
            {(["timeline", "changes"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 capitalize transition-colors", tab === t ? "bg-muted text-foreground" : "text-muted-foreground")}>
                {t === "timeline" ? <ListTree className="size-3" /> : <FileCode2 className="size-3" />} {t}
                {t === "changes" && r.files?.length ? ` (${r.files.length})` : ""}
              </button>
            ))}
          </div>
          {tab === "timeline" ? (
            <ol className="relative ml-4 space-y-2.5 border-l border-border py-3 pl-4 pr-1">
              {r.steps.map((s, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[23px] top-0 rounded-full bg-card p-0.5"><StepIcon s={s.status} i={i} /></span>
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn(s.status === "pending" && "text-muted-foreground")}>{s.label}</span>
                    {s.ms != null && <span className="shrink-0 text-muted-foreground">{fmt(s.ms)}</span>}
                  </div>
                  {s.detail && <p className="mt-0.5 text-muted-foreground">{s.detail}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <ul className="space-y-1 px-1 py-2 font-mono">
              {r.files?.length ? r.files.map((f) => <li key={f} className="truncate rounded bg-muted/40 px-2 py-1">{f}</li>) : <li className="text-muted-foreground">No file changes yet.</li>}
            </ul>
          )}
        </div>
      )}
      {!running && <MessageActions kind="build" projectId={projectId} replyKey={`build:${r.id}`} prompt={r.prompt} initialRating={ratings?.[`build:${r.id}`]} text={r.summary ?? r.notes?.join("\n\n") ?? ""} onRetry={onRetry ? () => onRetry(r.prompt) : undefined} />}
      {r.balanceAfter != null && !running && <p className="px-1 text-[11px] text-muted-foreground">{r.balanceAfter} credits left</p>}
    </div>
  );
}

export function BuildDetailsTimeline({ runs, onPreview, onRetry, projectId, ratings }: { runs: BuildRun[]; onPreview?: () => void; onRetry?: (prompt: string) => void; projectId: string; ratings?: Record<string, "up" | "down"> | undefined }) {
  if (!runs.length) return null;
  return (
    <div className="space-y-4">
      {[...runs].reverse().map((r, i, all) => <RunCard key={r.id} r={r} onPreview={onPreview} onRetry={onRetry} projectId={projectId} ratings={ratings} latest={i === all.length - 1} />)}
    </div>
  );
}
