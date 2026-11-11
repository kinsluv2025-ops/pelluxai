import { createFileRoute } from "@tanstack/react-router";

/** Serves a published project's own app manifest, so installing from /p/<slug> installs that app (not Pellux AI). */
export const Route = createFileRoute("/p/$slug/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const slug = String(params.slug).toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(slug)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: project } = await (supabaseAdmin as any)
          .from("projects").select("id, name, custom_domain")
          .eq("published_slug", slug).eq("is_published", true).maybeSingle();
        if (!project) return new Response("Not found", { status: 404 });
        const { data: files } = await supabaseAdmin.from("project_files").select("path, content")
          .eq("project_id", project.id).in("path", ["public/manifest.webmanifest", "public/manifest.json", "manifest.webmanifest", "manifest.json"]);
        let m: any = {};
        try { m = JSON.parse(files?.[0]?.content ?? "{}"); } catch { m = {}; }
        const base = `/p/${slug}`;
        const assetOrigin = project.custom_domain ? `https://${project.custom_domain}` : null;
        const icons = (Array.isArray(m.icons) ? m.icons : [])
          .map((i: any) => {
            const src = String(i?.src ?? "");
            if (/^https?:\/\//.test(src)) return i;
            return assetOrigin ? { ...i, src: assetOrigin + (src.startsWith("/") ? src : "/" + src) } : null;
          })
          .filter(Boolean);
        const out = {
          ...m,
          name: m.name || project.name,
          short_name: m.short_name || m.name || project.name,
          id: base,
          start_url: base,
          scope: base,
          display: m.display || "standalone",
          icons,
        };
        return new Response(JSON.stringify(out), {
          headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=300" },
        });
      },
    },
  },
});
