const OWN_HOSTS = /(^|\.)(lovable\.app|lovable\.dev|lovableproject\.com)$|^(www\.)?pelluxai\.(com|app)$|^localhost$|^127\./;
const RESERVED_SUBS = new Set(["www", "api", "app", "admin", "mail", "docs"]);
const SANDBOX = "sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox";

/**
 * Owner-authored HTML always runs sandboxed. Pages on shared Pellux hosts
 * (name.pelluxai.com / name.pelluxai.app) and on unverified domains get an
 * opaque origin, so their scripts can never read or write storage or cookies
 * belonging to Pellux AI or other projects. Only a custom domain whose
 * ownership was verified keeps its own origin (needed for in-app sign-in),
 * because that origin belongs solely to the project owner.
 */
function pageHeaders(ownOrigin: boolean): Record<string, string> {
  return {
    "content-type": "text/html; charset=utf-8",
    "content-security-policy": ownOrigin ? `${SANDBOX} allow-same-origin` : SANDBOX,
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "cache-control": "public, max-age=30",
  };
}

/**
 * Paths the app itself must answer, even when the request arrives on a project's
 * custom domain: API calls, the drop-in sign-in script and any file with an
 * extension. Without this, every GET on a custom domain (including a page's own
 * `location.origin + "/api/..."` data call) would be answered with the project's
 * index.html instead of the real response.
 */
export function isAppOwnedPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/") || /\.[a-z0-9]{1,8}$/.test(pathname);
}

/** Serves published projects on name.pelluxai.app (or name.pelluxai.com) or on a user's custom domain. */
export async function serveCustomDomain(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  const host = (url.hostname || "").toLowerCase();
  if (!host || OWN_HOSTS.test(host)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (isAppOwnedPath(url.pathname)) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const sub = host.match(/^([a-z0-9][a-z0-9-]{1,47})\.pelluxai\.(?:com|app)$/)?.[1];
  let query = (supabaseAdmin as any).from("projects").select("id, custom_domain_verified").eq("is_published", true);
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
  const ownOrigin = !sub && project.custom_domain_verified === true;
  return new Response(await renderPublishedHtml(supabaseAdmin, project.id, file.content), {
    headers: pageHeaders(ownOrigin),
  });
}
