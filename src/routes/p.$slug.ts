import { createFileRoute } from "@tanstack/react-router";

/** Public viewer for published projects. Serves index.html of published projects, compiling React source projects on request. */
export const Route = createFileRoute("/p/$slug")({
  server: {
    handlers: {
      GET: async ({ params }) => {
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
        let html = file.content;
        // React/TS source projects have no build output: compile them the same way the editor preview does.
        if (/<script[^>]+src=["'][^"']+\.(?:tsx|ts|jsx)["']/i.test(html)) {
          const { data: files } = await supabaseAdmin
            .from("project_files")
            .select("path, content")
            .eq("project_id", project.id)
            .neq("path", "package-lock.json")
            .limit(1000);
          const { compileProject } = await import("@/lib/browser-compiler");
          const result = compileProject((files ?? []) as { path: string; content: string }[]);
          if ("html" in result) html = result.html;
        }
        return new Response(html, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "content-security-policy": "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox",
            "cache-control": "public, max-age=30",
          },
        });
      },
    },
  },
});
