import { createFileRoute } from "@tanstack/react-router";

// Redirects to a fresh short-lived download link for a finished gateway video.
// Job ids are long random tokens and only finished clips are served.
export const Route = createFileRoute("/api/public/video/$jobId")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!/^video_[a-z0-9]{10,}$/i.test(params.jobId)) return new Response("Not found", { status: 404 });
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
