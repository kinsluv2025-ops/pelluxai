/** Public address of Pellux AI. */
export const CUSTOM_DOMAIN_URL = "https://pelluxai.com";
export const LOVABLE_URL = "https://pelluxai.lovable.app";
export const SITE_URL = CUSTOM_DOMAIN_URL;
export const API_BASE = `${SITE_URL}/api/public/v1`;

/** Published projects get their own address under this domain: https://<link-name>.pelluxai.app */
export const PUBLISH_DOMAIN = "pelluxai.app";
/**
 * Whether *.pelluxai.app already reaches Pellux hosting. While false, the links
 * the app hands out stay on pelluxai.com/p/<link-name>, so nobody gets a dead link.
 */
export const PUBLISH_DOMAIN_LIVE = false;

/** The public address handed out for a published project. */
export function publishedAppUrl(slug: string): string {
  return PUBLISH_DOMAIN_LIVE ? `https://${slug}.${PUBLISH_DOMAIN}` : `${SITE_URL}/p/${slug}`;
}

/** The link name in a host like myapp.pelluxai.app; null for the bare domain, www and deeper names. */
export function publishSubdomain(host: string): string | null {
  const m = /^([a-z0-9][a-z0-9-]{1,47})\.pelluxai\.app$/.exec(host.toLowerCase());
  return m?.[1] && m[1] !== "www" ? m[1] : null;
}

/** Where a visit to the bare publish domain (pelluxai.app / www.pelluxai.app) is sent: the main site. */
export function publishDomainRedirect(host: string, pathAndSearch: string): string | null {
  return /^(www\.)?pelluxai\.app$/.test(host.toLowerCase()) ? `${SITE_URL}${pathAndSearch}` : null;
}

/** Returns a safe base for payment redirects: only our own sites are allowed. */
export function safeReturnBase(returnUrl: string | undefined): string {
  if (!returnUrl) return SITE_URL;
  try {
    const u = new URL(returnUrl);
    const host = u.hostname.toLowerCase();
    const ok =
      u.protocol === "https:" &&
      (host === "pelluxai.com" || host === "www.pelluxai.com" || host === "pelluxai.lovable.app" || host === "id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app");
    return ok ? u.origin : SITE_URL;
  } catch {
    return SITE_URL;
  }
}
