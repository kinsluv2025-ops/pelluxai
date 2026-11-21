import { createFileRoute } from "@tanstack/react-router";

// Redirects to a fresh short-lived download link for a finished gateway video.
// Requires a short-lived signature issued to the video's owner.
export const Route = createFileRoute("/api/public/video/$jobId")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        if (!/^video_[a-z0-9]{10,}$/i.test(params.jobId)) return new Response("Not found", { status: 404 });
        // Only links signed for the owner when their gallery loaded are served.
        const { verifyVideoSignature } = await import("@/lib/video-link.server");
        const q = new URL(request.url).searchParams;
        if (!(await verifyVideoSignature(params.jobId, q.get("exp"), q.get("sig"))))
          return new Response("Not found", { status: 404 });
        const key = process.env["LOVABLE_API_KEY"];
        if (!key) return new Response("Video unavailable", { status: 503 });
        const res = await fetch(
          `https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(params.jobId)}/content`,
          { redirect: "manual", headers: { Authorization: `Bearer ${key}` } },
        );
        const location = res.headers.get("location");
        if (res.status >= 300 && res.status < 400 && location)
          return new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "private, max-age=600" } });
        return new Response("Video not available", { status: res.status === 404 ? 404 : 502 });
      },
    },
  },
});
