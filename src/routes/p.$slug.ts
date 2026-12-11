import { createFileRoute } from "@tanstack/react-router";
import { publishedSandbox } from "@/lib/published-sandbox";

/** Public viewer for published projects. Serves index.html of published projects, compiling React source projects and inlining static assets on request. */
export const Route = createFileRoute("/p/$slug")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const slug = String(params.slug).toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(slug)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: project } = await (supabaseAdmin as any)
          .from("projects")
          .select("id")
          .eq("published_slug", slug)
          .eq("is_published", true)
          .maybeSingle();
        if (!project) return new Response("This project is not published.", { status: 404 });
        const { data: file } = await supabaseAdmin
          .from("project_files")
          .select("content")
          .eq("project_id", project.id)
          .eq("path", "index.html")
          .maybeSingle();
        if (!file) return new Response("This project has no index.html yet.", { status: 404 });
        // Count this page view for the app owner's Admin visitor analytics (anonymous, no raw IP stored).
        try {
          const { recordPublishedVisit } = await import("@/lib/published-visits.server");
          await recordPublishedVisit(supabaseAdmin, request, `/p/${slug}`);
        } catch { /* analytics must never block the page */ }
        const { renderPublishedHtml } = await import("@/lib/published-html.server");
        let html = await renderPublishedHtml(supabaseAdmin, project.id, file.content);
        // Use this project's own app manifest so "Install app" installs this app, not Pellux AI.
        html = html.replace(/<link[^>]+rel=["']manifest["'][^>]*>/gi, "");
        const tag = `<link rel="manifest" href="/p/${slug}/manifest.webmanifest" crossorigin="anonymous">`;
        html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tag}</head>`) : tag + html;
        return new Response(html, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-security-policy": publishedSandbox(),
            "cache-control": "public, max-age=30",
          },
        });
      },
    },
  },
});
