import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { isPrivateGenerationMedia } from "@/lib/generation-media";

// Limit parallel downloads so the gallery doesn't overload the server.
const MAX_PARALLEL = 3;
let active = 0;
const waiters: Array<() => void> = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((r) => waiters.push(r));
  active++;
  try { return await fn(); } finally { active--; waiters.shift()?.(); }
}

/** Fetch each private image separately with the same account's bearer token. */
export function GenerationImage({ url, alt, preserveAspect = false }: { url: string; alt: string; preserveAspect?: boolean }) {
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
        const blob = await withSlot(async () => {
          for (let attempt = 0; ; attempt++) {
            const { data } = await supabase.auth.getSession();
            if (!data.session) throw new Error("Sign in to view this image.");
            const response = await fetch(url, {
              headers: { Authorization: `Bearer ${data.session.access_token}` },
              signal: controller.signal,
            });
            if (response.ok) return response.blob();
            if (response.status < 500 || attempt >= 2) throw new Error("Could not load image.");
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        });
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
    {visibleUrl ? <img src={visibleUrl} alt={alt} loading="lazy" className={preserveAspect ? 'h-auto w-full object-contain' : 'aspect-square w-full object-cover'} /> :
      <div className="grid aspect-square place-items-center bg-muted text-sm text-muted-foreground">
        {error ? "Could not load this image." : <Loader2 aria-label="Loading image" className="size-5 animate-spin" />}
      </div>}
    {visibleUrl && <div className="px-3 pt-2"><Button size="sm" variant="outline" asChild>
      <a href={visibleUrl} download="pellux-ai-image.png" aria-label="Download image"><Download className="size-3.5" /></a>
    </Button></div>}
  </>;
}
