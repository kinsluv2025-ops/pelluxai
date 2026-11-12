import { useState } from "react";
import { ImagePlus, Loader2, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { generateImage, updateProject } from "@/lib/app.functions";
import { isPrivateGenerationMedia } from "@/lib/generation-media";

type P = { id: string; name: string; description: string | null; banner_url?: string | null };

/** Shrinks a picture to a wide 1200×400 banner so it stays small when saved. */
async function toBanner(blob: Blob): Promise<string> {
  const bmp = await createImageBitmap(blob);
  const W = 1200, H = 400;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const scale = Math.max(W / bmp.width, H / bmp.height);
  const w = bmp.width * scale, h = bmp.height * scale;
  c.getContext("2d")!.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
  return c.toDataURL("image/webp", 0.8);
}

async function fetchImage(url: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (isPrivateGenerationMedia(url)) {
    const { data } = await supabase.auth.getSession();
    if (data.session) headers["Authorization"] = `Bearer ${data.session.access_token}`;
  }
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("Could not load the generated picture.");
  return r.blob();
}

export function ProjectBannerDialog({ project }: { project: P }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [preview, setPreview] = useState<string | null>(project.banner_url ?? null);
  const [busy, setBusy] = useState<"ai" | "save" | null>(null);

  const save = async (value: string | null) => {
    setBusy("save");
    try {
      await updateProject({ data: { id: project.id, name: project.name, description: project.description, bannerUrl: value } });
      await qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success(value ? "Banner saved" : "Banner removed");
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save banner.");
    } finally { setBusy(null); }
  };

  const generate = async () => {
    setBusy("ai");
    try {
      const idea = prompt.trim() || `${project.name}${project.description ? ` — ${project.description}` : ""}`;
      const res = await generateImage({
        data: {
          prompt: `Wide website cover banner for an app called "${project.name}". ${idea}. Modern, clean, eye-catching, no text, no words, no letters.`,
          size: "1536x1024",
        },
      });
      const url = res[0]?.url;
      if (!url) throw new Error("No picture came back. Try again.");
      setPreview(await toBanner(await fetchImage(url)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not generate banner.");
    } finally { setBusy(null); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) setPreview(project.banner_url ?? null); }}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="Project banner"><ImagePlus className="size-4" /></Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>Banner for {project.name}</DialogTitle></DialogHeader>
        <div className="aspect-[3/1] overflow-hidden rounded-lg border border-dashed border-border bg-muted/30">
          {busy === "ai" ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Creating your banner…</div>
          ) : preview ? (
            <img src={preview} alt="Banner preview" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No banner yet</div>
          )}
        </div>
        <div className="space-y-2">
          <Textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe the banner (optional) — e.g. warm African sunset, colourful market" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={generate} disabled={!!busy}><Sparkles className="size-4" />Generate with AI</Button>
            <Button size="sm" variant="outline" asChild disabled={!!busy}>
              <label className="cursor-pointer"><Upload className="size-4" />Upload
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = "";
                  if (f) try { setPreview(await toBanner(f)); } catch { toast.error("Could not read that picture."); }
                }} />
              </label>
            </Button>
            {project.banner_url && (
              <Button size="sm" variant="ghost" onClick={() => save(null)} disabled={!!busy}><Trash2 className="size-4" />Remove</Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">AI banners use image credits.</p>
        </div>
        <Button onClick={() => preview && save(preview)} disabled={!preview || !!busy || preview === project.banner_url}>
          {busy === "save" && <Loader2 className="size-4 animate-spin" />}Save banner
        </Button>
      </DialogContent>
    </Dialog>
  );
}
