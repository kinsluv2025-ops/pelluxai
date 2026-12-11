import { useEffect, useState } from "react";
import { createClientId } from "@/lib/client-id";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Loader2, RotateCcw, Radio, Upload, Wand2, X } from "lucide-react";
import { toast } from "sonner";

import { MediaStudioTabs } from "@/components/media-studio-tabs";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import {
  createVideoJob,
  getVideoJobStatus,
  listGenerations,
  retryVideoJob,
} from "@/lib/app.functions";
import { VIDEO_MODELS, DEFAULT_VIDEO_MODEL } from "@/lib/ai/types";
import { describeVideoFailure } from "@/lib/video-errors";
import { getPublicPricing } from "@/lib/public-pricing.functions";
import { DURATION_CHOICES, durationLabel, planClips } from "@/lib/video-length";
import { submitVideoPart } from "@/lib/video-submission";
import { playableVideoParts } from '@/lib/video-progress';

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ACCEPTED_MEDIA = ".mp4,.webm,.jpg,.jpeg,.png,.webp,video/mp4,video/webm,image/*";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Video Studio — Pellux AI" },
      { name: "description", content: "Create video generation jobs and track their status." },
      { property: "og:title", content: "Video Studio — Pellux AI" },
      { property: "og:description", content: "Create videos and follow every part through completion in Pellux AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: VideoStudio,
});

function VideoStudio() {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [duration, setDuration] = useState(5);
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [model, setModel] = useState<string>(DEFAULT_VIDEO_MODEL);
  const [unavailableVideos, setUnavailableVideos] = useState<Set<string>>(new Set());

  const [live, setLive] = useState(false);
  // Starting image or clip for image-to-video / video-to-video.
  const [source, setSource] = useState<{ url: string; kind: "image" | "video"; label: string } | null>(
    null,
  );
  const [sourceLink, setSourceLink] = useState("");

  const readFile = (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("That file is larger than 4 MB. Use a smaller file or paste a link.");
      return;
    }
    const kind = file.type.startsWith("video/") ? "video" : "image";
    const reader = new FileReader();
    reader.onload = () => setSource({ url: String(reader.result), kind, label: file.name });
    reader.onerror = () => toast.error("That file could not be read.");
    reader.readAsDataURL(file);
  };

  const jobs = useQuery({
    queryKey: ["generations", "video"],
    queryFn: () => listGenerations({ data: { type: "video" } }),
    // Realtime pushes the updates; this is only a safety net.
    refetchInterval: 60_000,
  });

  // Push channel: any row change written by the status poller lands here
  // instantly, so previews appear the moment the provider finishes.
  useEffect(() => {
    const channel = supabase
      .channel("video-generations")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "generations" },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
        },
      )
      .subscribe((state) => setLive(state === "SUBSCRIBED"));
    return () => {
      setLive(false);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // Poll the provider for every job that has not settled yet; each poll writes
  // the row, which the realtime channel above turns into an immediate refresh.
  const pending = (jobs.data ?? []).filter(
    (job) => job.status !== "completed" && job.status !== "failed",
  );
  useEffect(() => {
    if (!pending.length) return;
    let cancelled = false;
    let checking = false;
    const tick = async () => {
      if (checking || cancelled) return;
      checking = true;
      try { await Promise.all(
        pending.map((job) => getVideoJobStatus({ data: { id: job.id } }).catch(() => null)),
      );
      if (!cancelled && !live) {
        await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
      }
      } finally { checking = false; }
    };
    void tick();
    const timer = setInterval(() => void tick(), 5_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pending.map((j) => j.id).join(","), queryClient, live]);

  const pricing = useQuery({ queryKey: ["public-pricing"], queryFn: () => getPublicPricing() });
  const perClip = pricing.data?.creditCosts.video ?? null;
  const clips = planClips(duration, model);
  const totalCost = perClip === null ? null : clips.length * perClip;

  const retry = useMutation({
    mutationFn: (id: string) => retryVideoJob({ data: { id } }),
    onSuccess: async (result) => {
      if (!result.ok) toast.error(result.error);
      else toast.success('Started a new video');
      await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Retry failed."),
  });

  const create = useMutation({
    mutationFn: async () => {
      if (clips.length === 1) {
        return submitVideoPart(() => createVideoJob({
          data: {
            prompt,
            model,
            durationSeconds: duration,
            aspectRatio,
            ...(source ? { sourceUrl: source.url, sourceKind: source.kind } : {}),
          },
        }));
      }
      const seriesId = createClientId();
      let made = 0;
      for (const [i, seconds] of clips.entries()) {
        const result = await submitVideoPart(() => createVideoJob({
          data: {
            prompt,
            model,
            durationSeconds: seconds,
            aspectRatio,
            seriesId,
            part: i + 1,
            parts: clips.length,
            ...(source && i === 0 ? { sourceUrl: source.url, sourceKind: source.kind } : {}),
          },
        }));
        if (result.ok === false) {
          return {
            ok: false as const,
            error: made
              ? `Started ${made} of ${clips.length} parts, then stopped: ${result.error}`
              : result.error,
          };
        }
        made += 1;
        await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
      }
      return { ok: true as const };
    },
    onSuccess: async (result) => {
      if (result.ok === false) toast.error(result.error);
      else toast.success(clips.length > 1 ? `Started ${clips.length} parts` : "Video job created");
      await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Video generation failed."),
  });

  return (
    <div className="mx-auto max-w-5xl p-6">
      <MediaStudioTabs />
      <PageHeader
        title="Video Studio"
        description="Video generation runs as an asynchronous job. Status updates as the provider reports progress."
      />
      <p className="-mt-2 mb-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Radio className={"size-3.5 " + (live ? "text-emerald-500" : "text-muted-foreground")} />
        {live ? "Live updates on — previews appear the moment a job finishes." : "Reconnecting to live updates…"}
      </p>

      <form
        className="grid gap-4 rounded-xl border border-border bg-card p-4 md:grid-cols-[1fr_180px_180px]"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="vprompt">Prompt</Label>
          <Textarea
            id="vprompt"
            rows={3}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="A drone shot over a misty forest at sunrise"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="duration">Duration</Label>
          <select
            id="duration"
            className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {DURATION_CHOICES.map((d) => (
              <option key={d} value={d}>
                {durationLabel(d)}
              </option>
            ))}
          </select>
          <Label htmlFor="vmodel">Model</Label>
          <select
            id="vmodel"
            className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {VIDEO_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <Label htmlFor="ratio">Aspect ratio</Label>
          <select
            id="ratio"
            className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value)}
          >
            {["16:9", "9:16", "1:1"].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col justify-end gap-2">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {clips.length > 1
              ? `${clips.length} clips of up to ${Math.max(...clips)} sec, played as one video. `
              : ""}
            Cost:{" "}
            <span className="font-medium text-foreground">
              {totalCost === null ? "…" : `${totalCost} credits`}
            </span>
          </p>
          <Button type="submit" className="w-full" disabled={create.isPending || !prompt.trim()}>
            {create.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {totalCost === null ? "Generate video" : `Generate · ${totalCost} credits`}
          </Button>
        </div>

        <div className="space-y-2 md:col-span-3">
          <Label>Start from a photo or clip (optional)</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" asChild>
              <label className="cursor-pointer">
                <Upload className="size-3.5" /> Import / upload media
                <input
                  type="file"
                  accept={ACCEPTED_MEDIA}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) readFile(file);
                    e.target.value = "";
                  }}
                />
              </label>
            </Button>
            <Input
              className="max-w-xs"
              placeholder="or paste an https:// link"
              value={sourceLink}
              onChange={(e) => setSourceLink(e.target.value)}
              aria-label="Media link"
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const url = sourceLink.trim();
                if (!/^https:\/\//i.test(url)) {
                  toast.error("Paste a link that starts with https://");
                  return;
                }
                const kind = /\.(mp4|webm|mov)(\?|$)/i.test(url) ? "video" : "image";
                setSource({ url, kind, label: url });
                setSourceLink("");
              }}
            >
              Use link
            </Button>
          </div>
          {source && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-2">
              {source.kind === "video" ? (
                <video src={source.url} className="h-16 rounded" muted />
              ) : (
                <img src={source.url} alt="" className="h-16 rounded object-cover" />
              )}
              <span className="max-w-xs truncate text-xs text-muted-foreground">
                {source.kind === "video" ? "Video" : "Image"} · {source.label}
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setSource(null)}>
                <X className="size-3.5" /> Remove
              </Button>
            </div>
          )}
        </div>
      </form>

      <div className="mt-6 space-y-3">
        {jobs.data?.length ? (
          groupSeries(jobs.data).map((entry) => {
            if (entry.kind === "series") return <SeriesCard key={entry.id} parts={entry.parts} />;
            const job = entry.job;
            const meta = (job.metadata ?? {}) as Record<string, unknown>;
            const attempts = Number(meta["attempts"] ?? 1);
            const lastError = typeof meta["lastError"] === "string" ? meta["lastError"] : null;
            const pollError =
              typeof meta["lastPollError"] === "string" ? meta["lastPollError"] : null;
            const failed = job.status === "failed";
            const retrying = !failed && !job.output_url && attempts > 1;
            const failure = describeVideoFailure(
              lastError,
              typeof meta["errorCategory"] === "string" ? (meta["errorCategory"] as string) : null,
            );
            return (
              <div key={job.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="line-clamp-1 text-sm">{job.prompt}</p>
                  <span
                    className={
                      "rounded-full border px-2 py-0.5 text-xs capitalize " +
                      (failed
                        ? "border-destructive/40 text-destructive"
                        : job.output_url
                          ? "border-border text-muted-foreground"
                          : "border-border")
                    }
                  >
                    {failed ? "Failed" : job.output_url ? "Completed" : retrying ? "Retrying" : job.status}
                  </span>
                </div>

                <div className="mt-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPrompt(job.prompt);
                      if (typeof meta["durationSeconds"] === "number")
                        setDuration(meta["durationSeconds"] as number);
                      if (typeof meta["aspectRatio"] === "string")
                        setAspectRatio(meta["aspectRatio"] as string);
                      if (job.model) setModel(job.model);
                      const src = typeof meta["sourceUrl"] === "string" ? meta["sourceUrl"] : null;
                      setSource(
                        src
                          ? {
                              url: src,
                              kind: meta["sourceKind"] === "video" ? "video" : "image",
                              label: src,
                            }
                          : null,
                      );
                      window.scrollTo({ top: 0, behavior: "smooth" });
                      toast.message("Loaded into the editor — change it and generate again.");
                    }}
                  >
                    <Wand2 className="size-3.5" /> Edit & remix
                  </Button>
                </div>

                {attempts > 1 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Attempt {attempts}
                    {meta["lastRetryAutomatic"] === true ? " (recovered automatically)" : ""}
                  </p>
                )}

                {job.output_url ? (
                  <div className="mt-3 space-y-2">
                    <video
                      controls
                      playsInline
                      preload="metadata"
                      src={job.output_url}
                      onError={() => setUnavailableVideos(current => new Set(current).add(job.id))}
                      onLoadedData={() => setUnavailableVideos(current => { const next = new Set(current); next.delete(job.id); return next; })}
                      className="w-full rounded-lg border border-border bg-black"
                    />
                    {unavailableVideos.has(job.id) && <p role="alert" className="text-sm text-destructive">This saved video file is unavailable. Older provider files may have expired.</p>}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <a href={job.output_url} download target="_blank" rel="noreferrer">
                          <Download className="size-3.5" /> Download
                        </a>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          const v = (e.currentTarget.closest("div.space-y-2") as HTMLElement | null)?.querySelector("video");
                          void v?.requestFullscreen?.();
                        }}
                      >
                        Watch full screen
                      </Button>
                      <Button size="sm" variant="ghost" asChild>
                        <a href={job.output_url} target="_blank" rel="noreferrer">
                          Open in a tab
                        </a>
                      </Button>
                    </div>
                  </div>
                ) : !failed ? (
                  <VideoProgress
                    createdAt={job.created_at}
                    status={job.status}
                    retrying={retrying}
                    pollError={pollError}
                    reported={typeof meta["progress"] === "number" ? (meta["progress"] as number) : null}
                  />
                ) : (
                  <div className="mt-3 space-y-2">
                    <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
                      <p className="flex items-start gap-2 font-medium text-destructive">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                        {failure.title}
                      </p>
                      <p className="text-muted-foreground">
                        <span className="text-foreground">What happened:</span> {failure.detail}
                        {attempts > 1
                          ? ` Automatic recovery was attempted ${attempts - 1} time(s).`
                          : ""}
                      </p>
                      <p className="text-muted-foreground">
                        <span className="text-foreground">What to do:</span> {failure.nextStep}
                      </p>
                      <p className="text-muted-foreground">
                        Provider: {job.provider ?? "unknown"} · Category: {failure.category}
                        {failure.retryable
                          ? failure.retryAfterSeconds
                            ? ` · Retry in ~${failure.retryAfterSeconds}s`
                            : " · Safe to retry now"
                          : " · Retrying will not help until this is resolved"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={retry.isPending || !failure.retryable}
                        onClick={() => retry.mutate(job.id)}
                      >
                        <RotateCcw className="size-3.5" /> {perClip === null ? 'Try again' : `Try again · ${perClip} credits`}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setPrompt(job.prompt)}>
                        Edit prompt
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState title="No video jobs yet" description="Created jobs will be listed here." />
        )}
      </div>
    </div>
  );
}

/** Rendering stages shown while the provider works, with rough timings. */
const STAGES = [
  { label: "Queued with the provider", until: 10 },
  { label: "Generating frames", until: 60 },
  { label: "Encoding the video", until: 110 },
  { label: "Finishing up", until: Infinity },
];

function VideoProgress({
  createdAt,
  status,
  retrying,
  pollError,
  reported,
}: {
  createdAt: string;
  status: string;
  retrying: boolean;
  pollError: string | null;
  reported?: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = Math.max(0, Math.round((now - new Date(createdAt).getTime()) / 1000));
  // Asymptotic progress: it keeps moving but never claims to be finished.
  const estimate = Math.min(95, Math.round(95 * (1 - Math.exp(-elapsed / 55))));
  const real = reported == null ? null : Math.round(reported <= 1 ? reported * 100 : reported);
  const percent = real == null ? estimate : Math.max(0, Math.min(99, real));
  const stage = STAGES.find((s) => elapsed < s.until) ?? STAGES[STAGES.length - 1]!;
  const mins = Math.floor(elapsed / 60);
  const secs = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin" />
          {retrying ? "Recovering after a provider failure — a new job is running." : stage.label}
        </span>
        <span className="tabular-nums">
          {percent}% · {mins}:{secs}
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all duration-1000 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Status: {status}. The finished video appears here automatically — you can leave this page
        open.
      </p>
      {pollError && (
        <p className="flex items-center gap-2 text-xs text-amber-500">
          <AlertTriangle className="size-3.5" /> Status check problem: {pollError}
        </p>
      )}
    </div>
  );
}

type VideoRow = {
  id: string;
  prompt: string;
  status: string;
  output_url: string | null;
  metadata: unknown;
};

function seriesOf(job: VideoRow) {
  const m = (job.metadata ?? {}) as Record<string, unknown>;
  return typeof m["seriesId"] === "string" && Number(m["parts"]) > 1
    ? { id: m["seriesId"] as string, part: Number(m["part"] ?? 1), parts: Number(m["parts"]) }
    : null;
}

function groupSeries<T extends VideoRow>(rows: T[]) {
  const out: Array<{ kind: "single"; job: T } | { kind: "series"; id: string; parts: T[] }> = [];
  const seen = new Map<string, T[]>();
  for (const job of rows) {
    const s = seriesOf(job);
    if (!s) {
      out.push({ kind: "single", job });
      continue;
    }
    let list = seen.get(s.id);
    if (!list) {
      list = [];
      seen.set(s.id, list);
      out.push({ kind: "series", id: s.id, parts: list });
    }
    list.push(job);
  }
  for (const list of seen.values()) list.sort((a, b) => (seriesOf(a)?.part ?? 0) - (seriesOf(b)?.part ?? 0));
  return out;
}

/** Plays every finished part back to back, so the clips watch as one video. */
function SeriesCard({ parts }: { parts: VideoRow[] }) {
  const first = parts[0];
  const total = first ? seriesOf(first)?.parts ?? parts.length : parts.length;
  const ready = playableVideoParts(parts);
  const failedCount = parts.filter((p) => p.status === "failed").length;
  const [index, setIndex] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const current = ready[Math.min(index, ready.length - 1)];
  const allReady = ready.length === total;

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="line-clamp-1 text-sm">{first?.prompt}</p>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs">
          {allReady
            ? `Completed · ${total} parts`
            : failedCount
              ? `${failedCount} part(s) failed`
              : `${ready.length} of ${total} parts ready`}
        </span>
      </div>
      {current ? (
        <div className="mt-3 space-y-2">
          <video
            key={current.id}
            controls
            playsInline
            autoPlay={index > 0}
            preload="auto"
            src={current.output_url}
            onError={() => setUnavailable(true)}
            onLoadedData={() => setUnavailable(false)}
            onEnded={() => {
              if (index + 1 < ready.length) setIndex(index + 1);
            }}
            className="w-full rounded-lg border border-border bg-black"
          />
          {unavailable && <p role="alert" className="text-sm text-destructive">This video part is unavailable.</p>}
          <p className="text-xs text-muted-foreground">
            Playing part {Math.min(index, ready.length - 1) + 1} of {total}. Parts play one after
            another as one video.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setIndex(0)}>
              Play from start
            </Button>
            {ready.map((p, i) => (
              <Button key={p.id} size="sm" variant="ghost" asChild>
                <a href={p.output_url} download target="_blank" rel="noreferrer">
                  <Download className="size-3.5" /> Part {i + 1}
                </a>
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Making your parts…
        </p>
      )}
    </div>
  );
}
