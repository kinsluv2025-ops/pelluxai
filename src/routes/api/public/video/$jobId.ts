import { createFileRoute } from "@tanstack/react-router";
import { deliverVideo } from "@/lib/video-delivery.server";

// Streams saved videos through a revocable link issued to their owner.
export const Route = createFileRoute("/api/public/video/$jobId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { verifyVideoSignature } = await import("@/lib/video-link.server");
        return deliverVideo(request, params.jobId, {
          verify: verifyVideoSignature,
          isAvailable: async (jobId) => {
            // Signature validation precedes this privileged, existence-only read.
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data, error } = await supabaseAdmin.from("generations")
              .select("id").eq("job_id", jobId).eq("type", "video")
              .eq("status", "completed").limit(1).maybeSingle();
            return !error && Boolean(data);
          },
          fetchContent: async (jobId, playbackRequest) => {
            const key = process.env["LOVABLE_API_KEY"];
            if (!key) return new Response(null, { status: 503 });
            const range = playbackRequest.headers.get("Range");
            const rangeHeaders: Record<string, string> = range ? { Range: range } : {};
            const res = await fetch(
              `https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(jobId)}/content`,
              { redirect: "manual", signal: playbackRequest.signal,
                headers: { ...rangeHeaders, Authorization: `Bearer ${key}` } },
            );
            const location = res.headers.get("location");
            if (res.status >= 300 && res.status < 400 && location) {
              await res.body?.cancel();
              // Never disclose a reusable provider URL or forward our credentials.
              return fetch(location, { headers: rangeHeaders, signal: playbackRequest.signal });
            }
            return res;
          },
        });
      },
    },
  },
});
