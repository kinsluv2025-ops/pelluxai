/** Public address of Pellux AI. */
export const CUSTOM_DOMAIN_URL = "https://pelluxai.com";
export const LOVABLE_URL = "https://pelluxai.lovable.app";
export const SITE_URL = CUSTOM_DOMAIN_URL;
export const API_BASE = `${SITE_URL}/api/public/v1`;

/** Published projects get their own address under this domain: https://<link-name>.pelluxai.app */
export const PUBLISH_DOMAIN = "pelluxai.app";
/** Project pages live on the primary address: https://pelluxai.app/p/<link-name>. */
export const PROJECT_PAGE_BASE = `https://${PUBLISH_DOMAIN}`;
/**
 * Whether *.pelluxai.app reaches Pellux hosting (verified live). When false, the links
 * the app hands out stay on pelluxai.app/p/<link-name>, so nobody gets a dead link.
 */
export const PUBLISH_DOMAIN_LIVE: boolean = true;
/** Names kept for the platform itself; a project with one of these link names keeps its /p/ link. */
export const RESERVED_PUBLISH_NAMES: ReadonlySet<string> = new Set(["www", "api", "app", "admin", "mail", "docs"]);

/** Whether a link name can be its own address <link-name>.pelluxai.app. */
export function hasOwnAddress(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,46}[a-z0-9]$/.test(slug) && !RESERVED_PUBLISH_NAMES.has(slug);
}

/** The project page of a published project; never on pelluxai.com. */
export function projectPageUrl(slug: string): string {
  return `${PROJECT_PAGE_BASE}/p/${slug}`;
}

/** The public address handed out for a published project. */
export function publishedAppUrl(slug: string): string {
  return PUBLISH_DOMAIN_LIVE && hasOwnAddress(slug) ? `https://${slug}.${PUBLISH_DOMAIN}` : projectPageUrl(slug);
}

/** The link name in a host like myapp.pelluxai.app; null for the bare domain, www and deeper names. */
export function publishSubdomain(host: string): string | null {
  const m = /^([a-z0-9][a-z0-9-]{1,47})\.pelluxai\.app$/.exec(host.toLowerCase());
  return m?.[1] && m[1] !== "www" ? m[1] : null; // other reserved names are refused where the project is looked up
}

/** Returns a safe base for payment redirects: only our own sites are allowed. */
export function safeReturnBase(returnUrl: string | undefined): string {
  if (!returnUrl) return SITE_URL;
  try {
    const u = new URL(returnUrl);
    const host = u.hostname.toLowerCase();
    const ok =
      u.protocol === "https:" &&
      (host === "pelluxai.app" || host === "www.pelluxai.app" || host === "pelluxai.com" || host === "www.pelluxai.com" || host === "pelluxai.lovable.app" || host === "id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app");
    return ok ? u.origin : SITE_URL;
  } catch {
    return SITE_URL;
  }
}
