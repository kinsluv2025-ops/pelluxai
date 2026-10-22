import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { isPrivateGenerationMedia } from "@/lib/generation-media";

/** Fetch each private image separately with the same account's bearer token. */
export function GenerationImage({ url, alt }: { url: string; alt: string }) {
  const privateMedia = isPrivateGenerationMedia(url);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!isPrivateGenerationMedia(url)) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setSource(null);
    setError(false);
    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!data.session) throw new Error("Sign in to view this image.");
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${data.session.access_token}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Could not load image.");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  const visibleUrl = privateMedia ? source : url;
  return <>
    {visibleUrl ? <img src={visibleUrl} alt={alt} loading="lazy" className="aspect-square w-full object-cover" /> :
      <div className="grid aspect-square place-items-center bg-muted text-sm text-muted-foreground">
        {error ? "Could not load this image." : <Loader2 aria-label="Loading image" className="size-5 animate-spin" />}
      </div>}
    {visibleUrl && <div className="px-3 pt-2"><Button size="sm" variant="outline" asChild>
      <a href={visibleUrl} download="pellux-ai-image.png" aria-label="Download image"><Download className="size-3.5" /></a>
    </Button></div>}
  </>;
}