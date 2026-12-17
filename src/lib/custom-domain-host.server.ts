import { publishedSandbox } from "./published-sandbox";
import { canonicalRedirect } from "./domain-canonical";
import { publishSubdomain } from "./site";
const OWN_HOSTS = /(^|\.)(lovable\.app|lovable\.dev|lovableproject\.com)$|^(www\.)?pelluxai\.(com|app)$|^localhost$|^127\./;
const RESERVED_SUBS = new Set(["www", "api", "app", "admin", "mail", "docs"]);
const dnsCheckTimes = new Map<string, number>();

/**
 * Owner-authored HTML always runs sandboxed. Pages on shared Pellux hosts
 * (name.pelluxai.com / name.pelluxai.app) and on unverified domains get an
 * opaque origin, so their scripts can never read or write storage or cookies
 * belonging to Pellux AI or other projects. Only a custom domain whose
 * ownership was verified keeps its own origin (needed for in-app sign-in),
 * because that origin belongs solely to the project owner.
 */
export function pageHeaders(ownOrigin: boolean, forwarded = false): Record<string, string> {
  return {
    "content-type": "text/html; charset=utf-8",
    // Forwarding headers are public input, never proof of the browser's origin.
    "content-security-policy": publishedSandbox(ownOrigin && !forwarded),
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "cache-control": forwarded ? "no-store" : "public, max-age=30",
    "vary": "X-Custom-Domain, X-Forwarded-Host",
  };
}

export function customDomainTarget(request: Request): { host: string; forwarded: boolean } | null {
  const actualHost = new URL(request.url).hostname.toLowerCase();
  if (!OWN_HOSTS.test(actualHost)) return { host: actualHost, forwarded: false };
  // Accept proxy targets only on the production origin, not preview or localhost.
  if (actualHost !== "pelluxai.com" && actualHost !== "www.pelluxai.com") return null;
  const custom = request.headers.get("x-custom-domain");
  const forwarded = request.headers.get("x-forwarded-host");
  const host = (custom ?? forwarded ?? "").toLowerCase();
  if (custom !== null && forwarded !== null && custom.toLowerCase() !== forwarded.toLowerCase()) return null;
  if (host.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return null;
  // Published apps arrive forwarded as <link-name>.pelluxai.app; every other Pellux name is refused.
  if (OWN_HOSTS.test(host) || (/\.pelluxai\.(com|app)$/.test(host) && !publishSubdomain(host))) return null;
  return { host, forwarded: true };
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
  const target = customDomainTarget(request);
  if (!target) return null;
  const { host, forwarded } = target;
  if (!host || OWN_HOSTS.test(host)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  // Root-level .txt files (ad-network ownership checks, ads.txt) come from the project itself.
  const rootTxt = /^\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.txt$/.test(url.pathname) ? url.pathname.slice(1) : null;
  const manifestPath = url.pathname === "/manifest.webmanifest" || url.pathname === "/manifest.json";
  // The project's own sitemap; without this the platform's sitemap would answer on the project's address.
  const sitemapPath = url.pathname === "/sitemap.xml";
  if (!rootTxt && !manifestPath && !sitemapPath && isAppOwnedPath(url.pathname)) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const sub = host.match(/^([a-z0-9][a-z0-9-]{1,47})\.pelluxai\.(?:com|app)$/)?.[1];
  let query = (supabaseAdmin as any).from("projects").select("id, name, published_slug, custom_domain, custom_domain_verified").eq("is_published", true);
  if (sub) {
    if (RESERVED_SUBS.has(sub)) return null;
    query = query.eq("published_slug", sub);
  } else if (/\.pelluxai\.(com|app)$/.test(host)) {
    return null;
  } else {
    query = query.in("custom_domain", [host, host.replace(/^www\./, "")]);
    if (forwarded) query = query.eq("custom_domain_verified", true);
  }
  const { data: project } = await query.limit(1).maybeSingle();
  if (!project) return sub || forwarded ? new Response("This project is not published or its domain is not verified.", { status: 404, headers: { "cache-control": "no-store" } }) : null;
  // One canonical address: the companion name (www vs. bare) sends visitors to the
  // address the owner saved. Done before analytics so a redirect is not a page view.
  const redirect = canonicalRedirect(url, host, String(project.custom_domain ?? ""));
  if (redirect) {
    return new Response(null, { status: 301, headers: { location: redirect, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }
  if (manifestPath) {
    const { data: files } = await supabaseAdmin.from("project_files").select("content")
      .eq("project_id", project.id).in("path", ["public/manifest.webmanifest", "public/manifest.json", "manifest.webmanifest", "manifest.json"]).limit(1);
    if (!files?.[0]) return new Response("No app manifest", { status: 404 });
    const { projectInstallManifest } = await import("./project-install-manifest");
    return new Response(request.method === "HEAD" ? null : JSON.stringify(projectInstallManifest(files[0].content, project.name, "/", `https://${host}`)), {
      headers: { "content-type": "application/manifest+json", "cache-control": "no-cache", "x-content-type-options": "nosniff", "access-control-allow-origin": "*" },
    });
  }
  const { data: file } = await supabaseAdmin
    .from("project_files")
    .select("content")
    .eq("project_id", project.id)
    .eq("path", sitemapPath ? "sitemap.xml" : rootTxt ?? "index.html")
    .maybeSingle();
  if (sitemapPath || rootTxt === "robots.txt") {
    const { projectSitemapXml, projectRobotsTxt } = await import("./project-sitemap");
    const body = sitemapPath ? projectSitemapXml(host, file?.content) : projectRobotsTxt(host, file?.content);
    return new Response(request.method === "HEAD" ? null : body, { headers: { "content-type": sitemapPath ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" } });
  }
  if (rootTxt) {
    if (!file) return null;
    return new Response(file.content, { headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" } });
  }
  if (!file) return new Response("This project has no index.html yet.", { status: 404 });
  const { renderPublishedHtml } = await import("@/lib/published-html.server");
  let ownOrigin = !sub && project.custom_domain_verified === true;
  // An arriving HTTPS visit after hosting DNS becomes ready activates the custom
  // origin without a scheduled job. Keep unverified projects sandboxed on failure.
  if (!sub && !ownOrigin && project.custom_domain && url.protocol === "https:" && Date.now() - (dnsCheckTimes.get(project.id) ?? 0) > 60_000) {
    if (dnsCheckTimes.size > 500) dnsCheckTimes.clear();
    dnsCheckTimes.set(project.id, Date.now());
    try {
      const { pelluxDnsRecords, inspectDomainDns, canAutomaticallyActivateDomain } = await import("@/lib/project-domain-dns.server");
      const records = pelluxDnsRecords(project.custom_domain, project.id);
      // Automatic activation is only for explicitly configured hosting records,
      // never merely a customer claim or the shared hosting address.
      if (canAutomaticallyActivateDomain(project.custom_domain, records)) {
        const result = await inspectDomainDns(project.custom_domain, records);
        if (result.available && result.verified) {
          const { data: changed, error } = await (supabaseAdmin as any).from("projects").update({ custom_domain_verified: true }).eq("id", project.id).eq("custom_domain", project.custom_domain).eq("custom_domain_verified", false).select("id");
          if (!error && changed?.length) ownOrigin = true;
        }
      }
    } catch { /* DNS outages must not enable an unverified origin. */ }
  }
  if (request.method === "GET" && project.published_slug) {
    // Count visits on custom domains and subdomains under the same project path as /p/<slug>.
    try {
      const { recordPublishedVisit } = await import("@/lib/published-visits.server");
      await recordPublishedVisit(supabaseAdmin, request, `/p/${project.published_slug}`);
    } catch { /* analytics must never block the page */ }
  }
  return new Response(await renderPublishedHtml(supabaseAdmin, project.id, file.content), {
    headers: { ...pageHeaders(ownOrigin, forwarded), "x-pellux-project-id": project.id },
  });
}
