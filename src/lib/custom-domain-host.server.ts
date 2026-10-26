const OWN_HOSTS = /(^|\.)(pelluxai\.com|lovable\.app|lovable\.dev|lovableproject\.com)$|^localhost$|^127\./;

/** If the request arrives on a user's custom domain, serve that published project's page. */
export async function serveCustomDomain(request: Request): Promise<Response | null> {
  const host = (new URL(request.url).hostname || "").toLowerCase();
  if (!host || OWN_HOSTS.test(host)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const bare = host.replace(/^www\./, "");
  const { data: project } = await (supabaseAdmin as any)
    .from("projects")
    .select("id")
    .in("custom_domain", [host, bare])
    .eq("is_published", true)
    .limit(1)
    .maybeSingle();
  if (!project) return null;
  const { data: file } = await supabaseAdmin
    .from("project_files")
    .select("content")
    .eq("project_id", project.id)
    .eq("path", "index.html")
    .maybeSingle();
  if (!file) return new Response("This project has no index.html yet.", { status: 404 });
  return new Response(file.content, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin",
      "cache-control": "public, max-age=30",
    },
  });
}
