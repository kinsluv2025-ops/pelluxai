import { createFileRoute } from "@tanstack/react-router";
import { deliverVideo, fetchVideoMedia } from "@/lib/video-delivery.server";

// Streams saved videos through a revocable link issued to their owner.
export const Route = createFileRoute("/api/public/video/$jobId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { verifyVideoSignature } = await import("@/lib/video-link.server");
        let saved: { output_url: string | null; job_id: string | null } | null = null;
        return deliverVideo(request, params.jobId, {
          verify: verifyVideoSignature,
          isAvailable: async (jobId) => {
            // Signature validation precedes this privileged, existence-only read.
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data, error } = await supabaseAdmin.from("generations")
              .select("id, output_url, job_id").eq(jobId.startsWith("video_") ? "job_id" : "id", jobId).eq("type", "video")
              .eq("status", "completed").limit(1).maybeSingle();
            if (error || !data) return false;
            const source = await supabaseAdmin.from("private_video_sources")
              .select("source_url").eq("generation_id", data.id).maybeSingle();
            if (source.error) return false;
            saved = { job_id: data.job_id, output_url: source.data?.source_url ?? data.output_url };
            return Boolean(saved);
          },
          fetchContent: async (_jobId, playbackRequest) => {
            if (!saved) return new Response(null, { status: 404 });
            const range = playbackRequest.headers.get("Range");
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
