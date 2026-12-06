/** Public address of Pellux AI. */
export const CUSTOM_DOMAIN_URL = "https://pelluxai.com";
export const LOVABLE_URL = "https://pelluxai.lovable.app";
export const SITE_URL = CUSTOM_DOMAIN_URL;
export const API_BASE = `${SITE_URL}/api/public/v1`;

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
