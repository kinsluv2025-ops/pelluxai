import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Film, Loader2, Maximize2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GenerationImage } from '@/components/generation-image';
import { Tool, ToolContent, ToolHeader } from '@/components/ai-elements/tool';
import { getVideoJobStatus } from '@/lib/app.functions';
import type { ChatMedia } from '@/lib/chat-media';
import { toast } from 'sonner';
import { videoPollInterval } from '@/lib/video-progress';

export function ChatMediaCard({ media, onAnimate }: { media: ChatMedia; onAnimate: (media: ChatMedia) => void }) {
  const [zoom, setZoom] = useState(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const video = useQuery({ queryKey: ['chat-video', media.id], queryFn: () => getVideoJobStatus({ data: { id: media.id } }),
    enabled: media.kind === 'video', retry: false,
    refetchInterval: (query) => videoPollInterval(query.state.data?.status),
    refetchOnWindowFocus: true,
  });
  const failed = video.data?.status === 'failed';
  const ready = media.kind === 'image' || video.data?.status === 'completed';
  const url = video.data?.output_url;
  const metadata = video.data?.metadata;
  const failureMessage = metadata && typeof metadata === 'object' && !Array.isArray(metadata) && typeof metadata['lastError'] === 'string'
    ? metadata['lastError'] : 'Video creation failed.';
  async function downloadVideo() {
    if (!url) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('This video is no longer available.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const a = document.createElement('a'); a.href = objectUrl; a.download = 'pellux-video.mp4'; a.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Download failed.'); }
  }
  return <div className="max-w-lg space-y-2">
    <Tool defaultOpen={false}>
      <ToolHeader type="tool-media" title={media.kind === 'image' ? 'Create image' : 'Create video'} state={failed ? 'output-error' : ready ? 'output-available' : 'input-available'} />
      <ToolContent><p className="whitespace-pre-wrap text-sm">{media.prompt}</p></ToolContent>
    </Tool>
    {media.kind === 'image' && media.url ? <>
      <GenerationImage url={media.url} alt={media.prompt} preserveAspect />
      <div className="flex gap-2">
        <Button variant="ghost" size="icon" aria-label="Expand image" title="Expand image" onClick={() => setZoom(true)}><Maximize2 className="size-4" /></Button>
        <Button variant="outline" size="sm" onClick={() => onAnimate(media)}><Film className="size-4" /> Animate to video</Button>
      </div>
      {zoom && <div role="dialog" aria-modal="true" aria-label="Expanded image" className="fixed inset-0 z-50 overflow-y-auto bg-background p-6">
        <Button variant="ghost" size="icon" className="fixed right-4 top-4" aria-label="Close expanded image" onClick={() => setZoom(false)}><X className="size-5" /></Button>
        <div className="mx-auto max-w-3xl"><GenerationImage url={media.url} alt={media.prompt} preserveAspect /></div>
      </div>}
    </> : media.kind === 'video' && ready && url ? <>
      <video src={url} controls playsInline loop preload="metadata" onLoadedData={() => setPlaybackError(null)} onError={() => setPlaybackError('This saved video file is unavailable. Older provider files may have expired.')} className="aspect-video w-full rounded-lg bg-muted" />
      {playbackError && <p role="alert" className="text-sm text-destructive">{playbackError}</p>}
      <Button variant="outline" size="sm" onClick={() => void downloadVideo()}><Download className="size-4" /> Download video</Button>
    </> : media.kind === 'video' ? <div role="status" className="flex aspect-video items-center justify-center gap-2 rounded-lg bg-muted text-sm text-muted-foreground">
      {failed ? <span>{failureMessage}</span> : ready ? <span>This saved video file is unavailable.</span> : <><Loader2 className="size-5 animate-spin" /> {video.error ? 'Connection interrupted; checking again…' : 'Creating video…'}</>}
    </div> : null}
  </div>;
}