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
        const base = `/p/${slug}`;
        const assetOrigin = project.custom_domain ? `https://${project.custom_domain}` : null;
        const { projectInstallManifest } = await import("@/lib/project-install-manifest");
        const out = projectInstallManifest(files?.[0]?.content ?? "{}", project.name, base, assetOrigin);
        return new Response(JSON.stringify(out), {
          headers: { "content-type": "application/manifest+json", "cache-control": "no-cache", "access-control-allow-origin": "*" },
        });
      },
    },
  },
});
