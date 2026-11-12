const OWN_HOSTS = /(^|\.)(lovable\.app|lovable\.dev|lovableproject\.com)$|^(www\.)?pelluxai\.(com|app)$|^localhost$|^127\./;
const RESERVED_SUBS = new Set(["www", "api", "app", "admin", "mail", "docs"]);
const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin",
  "cache-control": "public, max-age=30",
};

/** Serves published projects on name.pelluxai.app (or name.pelluxai.com) or on a user's custom domain. */
export async function serveCustomDomain(request: Request): Promise<Response | null> {
  const host = (new URL(request.url).hostname || "").toLowerCase();
  if (!host || OWN_HOSTS.test(host)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const sub = host.match(/^([a-z0-9][a-z0-9-]{1,47})\.pelluxai\.(?:com|app)$/)?.[1];
  let query = (supabaseAdmin as any).from("projects").select("id").eq("is_published", true);
  if (sub) {
    if (RESERVED_SUBS.has(sub)) return null;
    query = query.eq("published_slug", sub);
  } else if (/\.pelluxai\.(com|app)$/.test(host)) {
    return null;
  } else {
    query = query.in("custom_domain", [host, host.replace(/^www\./, "")]);
  }
  const { data: project } = await query.limit(1).maybeSingle();
  if (!project) return sub ? new Response("This project is not published.", { status: 404 }) : null;
  const { data: file } = await supabaseAdmin
    .from("project_files")
    .select("content")
    .eq("project_id", project.id)
    .eq("path", "index.html")
    .maybeSingle();
  if (!file) return new Response("This project has no index.html yet.", { status: 404 });
  const { renderPublishedHtml } = await import("@/lib/published-html.server");
  return new Response(await renderPublishedHtml(supabaseAdmin, project.id, file.content), { headers: HEADERS });
}
