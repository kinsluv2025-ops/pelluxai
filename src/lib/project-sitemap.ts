/** Sitemap and robots.txt for a published project's own address, so search engines never see the platform's pages there. */
const sameSite = (a: string, b: string) => a === b || a === `www.${b}` || `www.${a}` === b;
const hostOf = (url: string) => { try { return new URL(url.trim()).hostname.toLowerCase(); } catch { return ""; } };
const sitemapLocs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((match) => match[1] ?? "");

/** The saved sitemap when every page it lists is on this address; otherwise a one-page sitemap for the address. */
export function projectSitemapXml(host: string, saved: string | null | undefined): string {
  const locs = sitemapLocs(saved ?? "");
  if (saved && locs.length > 0 && locs.every((loc) => /^https:\/\//i.test(loc) && sameSite(hostOf(loc), host))) return saved;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://${host}/</loc></url>\n</urlset>\n`;
}

/** The saved robots.txt with any Sitemap line for another website pointed at this address instead. */
export function projectRobotsTxt(host: string, saved: string | null | undefined): string {
  const own = `Sitemap: https://${host}/sitemap.xml`;
  if (!saved || !saved.trim()) return `User-agent: *\nAllow: /\n\n${own}\n`;
  return saved.replace(/^[ \t]*sitemap[ \t]*:[ \t]*(\S+)[ \t]*$/gim, (line, url: string) => (sameSite(hostOf(url), host) ? line : own));
}
