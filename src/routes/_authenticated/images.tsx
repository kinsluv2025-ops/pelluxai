import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Copy, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { deleteGeneration, generateImage, listGenerations, getProviderStatus } from "@/lib/app.functions";
import { IMAGE_MODELS, DEFAULT_IMAGE_MODEL } from "@/lib/ai/types";

export const Route = createFileRoute("/_authenticated/images")({
  head: () => ({
    meta: [
      { title: "Image Studio — One Click AI" },
      { name: "description", content: "Generate images with One Click AI and manage your gallery." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ImageStudio,
});

function ImageStudio() {
  const queryClient = useQueryClient();
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [count, setCount] = useState(1);
  const [model, setModel] = useState<string>(DEFAULT_IMAGE_MODEL);

  const status = useQuery({ queryKey: ["providers"], queryFn: () => getProviderStatus() });
  const gallery = useQuery({
    queryKey: ["generations", "image"],
    queryFn: () => listGenerations({ data: { type: "image" } }),
  });

  const generate = useMutation({
    mutationFn: () =>
      generateImage({
        data: {
          prompt,
          negativePrompt: negativePrompt || undefined,
          size,
          count,
          model,
        },
      }),
    onSuccess: async () => {
      toast.success("Image generated");
      await queryClient.invalidateQueries({ queryKey: ["generations", "image"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Generation failed."),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteGeneration({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["generations", "image"] }),
  });

  const configured = status.data?.image.configured ?? true;

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title="Image Studio"
        description="Describe an image, choose your options, and generate."
      />

      {!configured && (
        <div className="mb-6 rounded-xl border border-border bg-card p-4 text-sm">
          Image generation is not configured yet. Add an image provider key to enable it.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <form
          className="space-y-4 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            generate.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="prompt">Prompt</Label>
            <Textarea
              id="prompt"
              rows={4}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A neon-lit Tokyo alley in the rain, cinematic"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="negative">Negative prompt</Label>
            <Input
              id="negative"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="blurry, text, watermark"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="size">Size</Label>
              <select
                id="size"
                className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                value={size}
                onChange={(e) => setSize(e.target.value)}
              >
                <option value="1024x1024">Square 1:1</option>
                <option value="1344x768">Landscape 16:9</option>
                <option value="768x1344">Portrait 9:16</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="count">Images</Label>
              <select
                id="count"
                className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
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
          </div>
          <Button type="submit" className="w-full" disabled={generate.isPending || !configured}>
            {generate.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            {generate.isPending ? "Generating…" : "Generate image"}
          </Button>
        </form>

        <div>
          {gallery.data?.length ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {gallery.data.map((item) => (
                <figure key={item.id} className="overflow-hidden rounded-xl border border-border bg-card">
                  {item.output_url && (
                    <img
                      src={item.output_url}
                      alt={item.prompt}
                      loading="lazy"
                      className="aspect-square w-full object-cover"
                    />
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
                      <Button size="sm" variant="outline" asChild>
                        <a href={item.output_url ?? "#"} download target="_blank" rel="noreferrer">
                          <Download className="size-3.5" />
                        </a>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => remove.mutate(item.id)}>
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
