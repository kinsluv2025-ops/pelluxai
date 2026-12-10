/**
 * The canonical address of a project's custom domain.
 *
 * A root domain and its `www` name are the same site, so only the name the owner
 * saved is canonical and the companion name redirects to it. Deeper subdomains
 * (`app.example.com`) have no companion: nothing else should serve them.
 */
export function companionHost(hostname: string): string | null {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (!h) return null;
  if (h.startsWith("www.")) return h.slice(4) || null;
  return h.split(".").length === 2 ? `www.${h}` : null;
}
