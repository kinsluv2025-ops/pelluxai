import { createFileRoute } from "@tanstack/react-router";
import { deliverVideo, fetchVideoMedia } from "@/lib/video-delivery.server";

// Streams saved videos through a revocable link issued to their owner.
export const Route = createFileRoute("/api/public/video/$jobId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { verifyVideoSignature } = await import("@/lib/video-link.server");
        let saved: { id: string; user_id: string; stored: boolean; output_url: string | null; job_id: string | null } | null = null;
        return deliverVideo(request, params.jobId, {
          verify: verifyVideoSignature,
          isAvailable: async (jobId) => {
            // Signature validation precedes this privileged, existence-only read.
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data, error } = await supabaseAdmin.from("generations")
              .select("id, user_id, metadata, output_url, job_id").eq(jobId.startsWith("video_") ? "job_id" : "id", jobId).eq("type", "video")
              .eq("status", "completed").limit(1).maybeSingle();
            if (error || !data) return false;
            // Suspended owners lose playback of every previously shared link.
            const owner = await supabaseAdmin.from("profiles").select("suspended").eq("id", data.user_id).maybeSingle();
            if (owner.error || owner.data?.suspended) return false;
            const source = await supabaseAdmin.from("private_video_sources")
              .select("source_url").eq("generation_id", data.id).maybeSingle();
            if (source.error) return false;
            const metadata = data.metadata;
            const stored = Boolean(metadata && typeof metadata === 'object' && !Array.isArray(metadata) && metadata['storedVideo'] === true);
            saved = { id: data.id, user_id: data.user_id, stored, job_id: data.job_id, output_url: source.data?.source_url ?? data.output_url };
            return Boolean(saved);
          },
          fetchContent: async (_jobId, playbackRequest) => {
            if (!saved) return new Response(null, { status: 404 });
            const range = playbackRequest.headers.get("Range");
            if (saved.stored) {
              const { getObject } = await import('@/lib/project-storage.server');
              const content = await getObject(saved.user_id, `videos/${saved.id}.mp4`);
              if (!content) return new Response(null, { status: 404 });
              const blob = await content.blob();
              const match = range?.match(/^bytes=(\d*)-(\d*)$/);
              if (match) {
                const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
                const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
                if (start > end || start >= blob.size) return new Response(null, { status: 416 });
                return new Response(blob.slice(start, end + 1), { status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${blob.size}`, 'Content-Length': String(end - start + 1) } });
              }
              return new Response(blob, { headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(blob.size) } });
            }
            const rangeHeaders: Record<string, string> = range ? { Range: range } : {};
            if (saved.output_url?.startsWith("https://")) {
              return fetchVideoMedia(saved.output_url, playbackRequest);
            }
            const key = process.env["LOVABLE_API_KEY"];
            if (!key || !saved.job_id || !/^video_[a-z0-9]+$/i.test(saved.job_id)) {
              return new Response(null, { status: 503 });
            }
            const res = await fetch(
              `https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(saved.job_id)}/content`,
              { redirect: "manual", signal: playbackRequest.signal,
                headers: { ...rangeHeaders, Authorization: `Bearer ${key}` } },
            );
            const location = res.headers.get("location");
            if (res.status >= 300 && res.status < 400 && location) {
              await res.body?.cancel();
              // Never disclose a reusable provider URL or forward our credentials.
              return fetchVideoMedia(location, playbackRequest);
            }
            return res;
          },
        });
      },
    },
  },
});
