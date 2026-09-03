import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import {
  createVideoJob,
  getProviderStatus,
  getVideoJobStatus,
  listGenerations,
} from "@/lib/app.functions";
import { VIDEO_MODELS, DEFAULT_VIDEO_MODEL } from "@/lib/ai/types";

export const Route = createFileRoute("/_authenticated/videos")({
  head: () => ({
    meta: [
      { title: "Video Studio — Click AI" },
      { name: "description", content: "Create video generation jobs and track their status." },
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

  const status = useQuery({ queryKey: ["providers"], queryFn: () => getProviderStatus() });
  const jobs = useQuery({
    queryKey: ["generations", "video"],
    queryFn: () => listGenerations({ data: { type: "video" } }),
    refetchInterval: 15_000,
  });

  // Poll the provider for every job that has not settled yet.
  const pending = (jobs.data ?? []).filter(
    (job) => job.status !== "completed" && job.status !== "failed",
  );
  useEffect(() => {
    if (!pending.length) return;
    const timer = setInterval(async () => {
      await Promise.all(
        pending.map((job) => getVideoJobStatus({ data: { id: job.id } }).catch(() => null)),
      );
      await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
    }, 8_000);
    return () => clearInterval(timer);
  }, [pending.map((j) => j.id).join(","), queryClient]);

  const configured = status.data?.video.configured ?? false;

  const create = useMutation({
    mutationFn: () =>
      createVideoJob({ data: { prompt, model, durationSeconds: duration, aspectRatio } }),
    onSuccess: async () => {
      toast.success("Video job created");
      await queryClient.invalidateQueries({ queryKey: ["generations", "video"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Video generation failed."),
  });

  return (
    <div className="mx-auto max-w-5xl p-6">
      <PageHeader
        title="Video Studio"
        description="Video generation runs as an asynchronous job. Status updates as the provider reports progress."
      />

      {!configured && (
        <div className="mb-6 rounded-xl border border-border bg-card p-4 text-sm">
          <strong className="font-medium">Video generation is not configured yet.</strong>
          <p className="mt-1 text-muted-foreground">
            Add a video provider key on the server to enable this studio. Click AI will never
            fabricate a generated video.
          </p>
        </div>
      )}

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
          <Label htmlFor="duration">Duration (s)</Label>
          <select
            id="duration"
            className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
          >
            {[5, 8, 10, 15].map((d) => (
              <option key={d} value={d}>
                {d}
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
        <div className="flex items-end">
          <Button type="submit" className="w-full" disabled={create.isPending || !configured}>
            {create.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Generate video
          </Button>
        </div>
      </form>

      <div className="mt-6 space-y-3">
        {jobs.data?.length ? (
          jobs.data.map((job) => (
            <div key={job.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="line-clamp-1 text-sm">{job.prompt}</p>
                <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize">
                  {job.status}
                </span>
              </div>
              {job.output_url ? (
                <video controls src={job.output_url} className="mt-3 w-full rounded-lg" />
              ) : job.status !== "failed" ? (
                <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Rendering — this page updates
                  automatically when the provider finishes.
                </p>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => {
                    setPrompt(job.prompt);
                    create.mutate();
                  }}
                >
                  <RotateCcw className="size-3.5" /> Retry
                </Button>
              )}
            </div>
          ))
        ) : (
          <EmptyState title="No video jobs yet" description="Created jobs will be listed here." />
        )}
      </div>
    </div>
  );
}
