import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Video,
  WandSparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import {
  deleteGeneration,
  generateImage,
  getProviderStatus,
  listGenerations,
  saveEditedImage,
} from "@/lib/app.functions";
import { IMAGE_MODELS, DEFAULT_IMAGE_MODEL } from "@/lib/ai/types";
import { streamImage } from "@/lib/stream-image";
import { GenerationImage } from "@/components/generation-image";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const ACCEPTED_MEDIA = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm";
const EDIT_PRESETS = [
  { label: "Enhance quality", prompt: "Enhance the overall image quality, clarity, lighting, color balance, and composition while keeping the main subject recognizable and natural." },
  { label: "Fix lighting", prompt: "Correct uneven lighting and exposure, recover highlight and shadow detail, and keep the scene natural." },
  { label: "Remove distractions", prompt: "Remove distracting background objects and visual clutter while preserving the main subject and composition." },
  { label: "Restore detail", prompt: "Restore lost detail, reduce blur and noise, and improve sharpness without making the result look artificial." },
  { label: "Clean background", prompt: "Create a clean, polished background that suits the subject while preserving the subject exactly." },
] as const;

const SIZE_PRESETS = [
  { value: "1024x1024", label: "Square 1:1 (1024×1024)" },
  { value: "1344x768", label: "Landscape 16:9 (1344×768)" },
  { value: "768x1344", label: "Portrait 9:16 (768×1344)" },
  { value: "1536x1024", label: "Photo 3:2 (1536×1024)" },
  { value: "1024x1536", label: "Poster 2:3 (1024×1536)" },
  { value: "1200x900", label: "Classic 4:3 (1200×900)" },
  { value: "1080x1350", label: "Instagram post 4:5 (1080×1350)" },
  { value: "1080x1920", label: "Story / Reel 9:16 (1080×1920)" },
  { value: "1200x630", label: "Social share (1200×630)" },
  { value: "1500x500", label: "Banner 3:1 (1500×500)" },
] as const;

function clampDim(n: number) {
  return Math.min(4096, Math.max(256, Math.round(Number(n) || 1024)));
}

/** The editing service accepts three sizes; pick the one with the closest shape. */
function toEditSize(size: string) {
  const [w = 1, h = 1] = size.split("x").map(Number);
  const ratio = w / h;
  if (ratio > 1.15) return "1536x1024";
  if (ratio < 0.87) return "1024x1536";
  return "1024x1024";
}

export const Route = createFileRoute("/_authenticated/images")({
  head: () => ({
    meta: [
      { title: "Image Studio — Pellux AI" },
      { name: "description", content: "Create images or upload a photo or video to edit and improve with Pellux AI." },
      { property: "og:title", content: "Image Studio — Pellux AI" },
      { property: "og:description", content: "Create images or upload media to edit and improve with Pellux AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ImageStudio,
});

function ImageStudio() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"create" | "edit">("create");
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [customW, setCustomW] = useState(1200);
  const [customH, setCustomH] = useState(800);
  const [count, setCount] = useState(1);
  const [model, setModel] = useState<string>(DEFAULT_IMAGE_MODEL);
  const [provider, setProvider] = useState<"auto" | "openai" | "gemini" | "gateway">("auto");
  const [quality, setQuality] = useState("high");
  const [sources, setSources] = useState<Array<{ file: File; url: string; kind: "image" | "video" }>>([]);
  const source = sources[0] ?? null;
  const [result, setResult] = useState<{ url: string; final: boolean } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;

  useEffect(() => () => sourcesRef.current.forEach((s) => URL.revokeObjectURL(s.url)), []);

  const chooseFiles = (files: File[]) => {
    if (!files.length) return;
    const next = [...sources];
    for (const file of files) {
      const isImage = ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type);
      const isVideo = file.type === "video/mp4" || file.type === "video/webm";
      if (!isImage && !isVideo) { setEditError("Use a JPG, PNG, WebP, GIF, MP4, or WebM file."); continue; }
      if (file.size > MAX_UPLOAD_BYTES) { setEditError("That file is larger than 20 MB. Choose a smaller image or video."); continue; }
      if (isVideo) {
        next.forEach((s) => URL.revokeObjectURL(s.url));
        next.length = 0;
        next.push({ file, url: URL.createObjectURL(file), kind: "video" });
        break;
      }
      if (next[0]?.kind === "video") { URL.revokeObjectURL(next[0].url); next.length = 0; }
      if (next.length >= 16) { toast.error("You can upload up to 16 pictures at once."); break; }
      next.push({ file, url: URL.createObjectURL(file), kind: "image" });
    }
    setSources(next);
    setResult(null);
  };

  const removeSource = (index: number) => {
    setSources((current) => {
      const item = current[index];
      if (item) URL.revokeObjectURL(item.url);
      return current.filter((_, i) => i !== index);
    });
    setResult(null);
  };

  const status = useQuery({ queryKey: ["providers"], queryFn: () => getProviderStatus() });
  const gallery = useQuery({
    queryKey: ["generations", "image"],
    queryFn: () => listGenerations({ data: { type: "image" } }),
  });

  const chosenSize =
    size === "custom"
      ? `${clampDim(customW)}x${clampDim(customH)}`
      : size;

  const generate = useMutation({
    mutationFn: () =>
      generateImage({
        data: {
          prompt,
          negativePrompt: negativePrompt || undefined,
          size: chosenSize,
          count,
          model,
          provider,
        },
      }),
    onSuccess: async () => {
      toast.success("Image generated");
      await queryClient.invalidateQueries({ queryKey: ["generations", "image"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Generation failed."),
  });

  const edit = useMutation({
    mutationFn: async () => {
      if (!source) throw new Error("Choose an image or video first.");
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Your session expired. Sign in again to continue.");
      const form = new FormData();
      for (const item of sources) form.append("media", item.file);
      form.set("prompt", prompt);
      form.set("size", toEditSize(chosenSize));
      form.set("quality", quality);
      let finalUrl = "";
      await streamImage(
        "/api/edit-image",
        form,
        (url, final) => {
          setResult({ url, final });
          if (final) finalUrl = url;
        },
        { Authorization: `Bearer ${token}` },
      );
      if (!finalUrl) throw new Error("The image provider returned no finished image.");
      const usedModel = source.kind === "video" ? "google/gemini-3.1-flash-image" : "openai/gpt-image-2.5-sunburst";
      await saveEditedImage({
        data: {
          prompt,
          outputUrl: finalUrl,
          sourceKind: source.kind,
          sourceName: (sources.length > 1 ? `${source.file.name} +${sources.length - 1}` : source.file.name).slice(0, 160),
          size: chosenSize,
          quality,
          model: usedModel,
        },
      });
    },
    onMutate: () => {
      setEditError(null);
      setResult(null);
    },
    onSuccess: async () => {
      toast.success("Edit finished and saved");
      await queryClient.invalidateQueries({ queryKey: ["generations", "image"] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Image editing failed.";
      setEditError(message);
      toast.error(message);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteGeneration({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["generations", "image"] }),
  });

  const configured = status.data?.image.configured ?? true;

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6">
      <PageHeader
        title="Image Studio"
        description="Create something new, or upload an image or video and make it better."
      />

      {!configured && (
        <div className="mb-6 rounded-xl border border-border bg-card p-4 text-sm">
          Image generation is not configured yet. Add an image provider key to enable it.
        </div>
      )}

      <div className="mb-5 inline-flex rounded-lg border border-border bg-muted p-1" aria-label="Image Studio mode">
        <Button type="button" size="sm" variant={mode === "create" ? "default" : "ghost"} onClick={() => setMode("create")}>
          <Sparkles className="size-4" /> Create
        </Button>
        <Button type="button" size="sm" variant={mode === "edit" ? "default" : "ghost"} onClick={() => setMode("edit")}>
          <WandSparkles className="size-4" /> Edit media
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <form
          className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "edit") edit.mutate();
            else generate.mutate();
          }}
        >
          {mode === "edit" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Source media</Label>
                <span className="text-xs text-muted-foreground">Multiple pictures or 1 video · 20 MB each</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_MEDIA}
                multiple
                className="sr-only"
                onChange={(event) => {
                  chooseFiles(Array.from(event.target.files ?? []));
                  event.target.value = "";
                }}
              />
              {source ? (
                <div className="space-y-2">
                  {source.kind === "video" ? (
                    <div className="overflow-hidden rounded-lg border border-border bg-background">
                      <video src={source.url} controls className="aspect-video w-full object-contain" />
                      <div className="flex items-center gap-2 border-t border-border p-2">
                        <Video className="size-4" />
                        <span className="min-w-0 flex-1 truncate text-xs">{source.file.name}</span>
                        <Button type="button" size="icon" variant="ghost" aria-label="Remove source" onClick={() => removeSource(0)}>
                          <X className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {sources.map((item, index) => (
                        <div key={item.url} className="relative aspect-square overflow-hidden rounded-lg border border-border bg-background">
                          <img src={item.url} alt={`Picture ${index + 1}`} className="size-full object-cover" />
                          <Button type="button" size="icon" variant="secondary" className="absolute right-1 top-1 size-7" aria-label={`Remove picture ${index + 1}`} onClick={() => removeSource(index)}>
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ))}
                      {sources.length < 16 && (
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:border-primary/60">
                          <Upload className="size-4" /> Add more
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={"flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-5 text-center transition-colors " + (isDragging ? "border-primary bg-primary/10" : "border-border bg-background hover:border-primary/60")}
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click();
                  }}
                  onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setIsDragging(false);
                    chooseFiles(Array.from(event.dataTransfer.files));
                  }}
                >
                  <span className="grid size-11 place-items-center rounded-full bg-primary/15 text-primary"><Upload className="size-5" /></span>
                  <div>
                    <p className="text-sm font-medium">Drop photos (select several at once) or a video here</p>
                    <p className="mt-1 text-xs text-muted-foreground">JPG, PNG, WebP, GIF, MP4, or WebM</p>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {EDIT_PRESETS.map((preset) => (
                  <Button key={preset.label} type="button" size="sm" variant="outline" onClick={() => setPrompt(preset.prompt)}>
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="prompt">{mode === "edit" ? "What should change?" : "Prompt"}</Label>
            <Textarea
              id="prompt"
              rows={4}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={mode === "edit" ? "Fix the lighting and remove the background clutter. Keep the person unchanged." : "A neon-lit Tokyo alley in the rain, cinematic"}
            />
          </div>
          {mode === "create" && <div className="space-y-1.5">
            <Label htmlFor="negative">Negative prompt</Label>
            <Input
              id="negative"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="blurry, text, watermark"
            />
          </div>}
          <div className="space-y-1.5">
            <Label htmlFor="size">Size</Label>
            <select
              id="size"
              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
              value={size}
              onChange={(e) => setSize(e.target.value)}
            >
              {SIZE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
              <option value="custom">Custom size…</option>
            </select>
            {size === "custom" && (
              <div className="flex items-center gap-2">
                <Input type="number" min={256} max={4096} step={8} aria-label="Width in pixels" value={customW} onChange={(e) => setCustomW(Number(e.target.value))} />
                <span className="text-muted-foreground">×</span>
                <Input type="number" min={256} max={4096} step={8} aria-label="Height in pixels" value={customH} onChange={(e) => setCustomH(Number(e.target.value))} />
                <span className="text-xs text-muted-foreground">px</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {mode === "create" ? <>
              <div className="space-y-1.5">
                <Label htmlFor="count">Images</Label>
                <select
                  id="count"
                  className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            </> : <div className="space-y-1.5">
              <Label htmlFor="quality">Quality</Label>
              <select id="quality" className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm" value={quality} onChange={(e) => setQuality(e.target.value)} disabled={source?.kind === "video"}>
                <option value="medium">Balanced</option>
                <option value="high">High</option>
                <option value="max">Maximum</option>
              </select>
            </div>}
          </div>
          {mode === "create" && <div className="space-y-1.5">
            <Label htmlFor="image-provider">Provider</Label>
            <select
              id="image-provider"
              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
              value={provider}
              onChange={(e) => setProvider(e.target.value as typeof provider)}
            >
              <option value="auto">Auto (Recommended)</option>
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="gateway">Platform Gateway</option>
            </select>
            <p className="text-xs text-muted-foreground">
              {provider === "auto" ? "Tries the best available provider with automatic fallback."
                : provider === "openai" ? "Uses your OpenAI key, falling back to Platform Gateway."
                : provider === "gemini" ? "Uses your Gemini key, falling back to OpenAI, then Platform Gateway."
                : "Uses platform credits and gateway models."}
            </p>
          </div>}
          {mode === "create" && <div className="space-y-1.5">
            <Label htmlFor="model">Model</Label>
            <select
              id="model"
              className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {IMAGE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>}
          {mode === "edit" && source?.kind === "video" && (
            <p className="text-xs text-muted-foreground">The AI will inspect the clip and create a polished still image from it.</p>
          )}
          <Button type="submit" className="w-full" disabled={(mode === "edit" ? edit.isPending || !source : generate.isPending) || !configured}>
            {(generate.isPending || edit.isPending) ? <Loader2 className="size-4 animate-spin" /> : mode === "edit" ? <WandSparkles className="size-4" /> : <Sparkles className="size-4" />}
            {mode === "edit" ? (edit.isPending ? "Editing…" : "Apply edit") : generate.isPending ? "Generating…" : "Generate image"}
          </Button>
        </form>

        <div className="min-w-0">
          {mode === "edit" && (result || edit.isPending || editError) && (
            <section className="mb-6 overflow-hidden rounded-lg border border-border bg-card" aria-live="polite">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold">Edited result</h2>
                  <p className="text-xs text-muted-foreground">{edit.isPending ? "Creating your improved version…" : result?.final ? "Finished and saved to your gallery" : "Preparing preview"}</p>
                </div>
                {result?.final && <span className="flex items-center gap-1 text-xs text-primary"><Check className="size-3.5" /> Ready</span>}
              </div>
              <div className="relative grid min-h-72 place-items-center bg-background p-3">
                {result ? <img src={result.url} alt="Edited result" className={"max-h-[580px] w-full object-contain transition-[filter] duration-500 " + (result.final ? "blur-0" : "blur-xl")} /> : editError ? (
                  <div className="max-w-md px-6 py-12 text-center"><AlertCircle className="mx-auto mb-3 size-8 text-destructive" /><p className="text-sm font-medium">The edit could not be completed</p><p className="mt-1 text-sm text-muted-foreground">{editError}</p></div>
                ) : <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground"><Loader2 className="size-7 animate-spin text-primary" />Working on your edit…</div>}
              </div>
              {result?.final && <div className="flex gap-2 border-t border-border p-3"><Button size="sm" variant="outline" asChild><a href={result.url} download="one-click-ai-edit.png"><Download className="size-4" /> Download</a></Button></div>}
            </section>
          )}
          <h2 className="mb-3 text-sm font-semibold">Your gallery</h2>
          {gallery.data?.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {gallery.data.map((item) => (
                <figure key={item.id} className="overflow-hidden rounded-lg border border-border bg-card">
                  {item.output_url && (
                    <GenerationImage url={item.output_url} alt={item.prompt} />
                  )}
                  <figcaption className="space-y-2 p-3">
                    <p className="line-clamp-2 text-xs text-muted-foreground">{item.prompt}</p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          void navigator.clipboard.writeText(item.prompt);
                          toast.success("Prompt copied");
                        }}
                      >
                        <Copy className="size-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" aria-label="Delete image" title="Delete image" onClick={() => remove.mutate(item.id)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <EmptyState title="No images yet" description="Your generated images will appear here." />
          )}
        </div>
      </div>
    </div>
  );
}
