import { describe, expect, it, vi } from "vitest";
import { customDomainTarget, pageHeaders, serveCustomDomain } from "./custom-domain-host.server";

const mocks = vi.hoisted(() => ({ project: { id: "vibesave", name: "VibeSave", custom_domain: "vibesave.xyz", custom_domain_verified: true }, eq: vi.fn(), manifest: null, files: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table) {
      const query = {
        select: () => query, eq: (...args) => { mocks.eq(...args); if (args[0] === "path") query.path = args[1]; return query; },
        in: () => query, limit: () => query,
        maybeSingle: async () => ({ data: table === "projects" ? mocks.project : { content: mocks.files[query.path] ?? "<h1>VibeSave</h1>" } }),
        then: (resolve) => resolve({ data: mocks.manifest ? [{ content: mocks.manifest }] : [] }),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/published-html.server", () => ({ renderPublishedHtml: async (_db, _id, html) => html }));

describe("Cloudflare custom-domain forwarding", () => {
  it("routes VibeSave using x-custom-domain", () => {
    expect(customDomainTarget(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": "vibesave.xyz" } }))).toEqual({ host: "vibesave.xyz", forwarded: true });
  });
  it("routes YDM using x-forwarded-host", () => {
    expect(customDomainTarget(new Request("https://pelluxai.com/", { headers: { "x-forwarded-host": "nameydm.com" } }))).toEqual({ host: "nameydm.com", forwarded: true });
  });
  it("rejects conflicting or malformed forwarding targets", () => {
    expect(customDomainTarget(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": "vibesave.xyz", "x-forwarded-host": "nameydm.com" } }))).toBeNull();
    for (const host of ["https://vibesave.xyz", "vibesave.xyz:443", "vibesave.xyz,evil.com", "pelluxai.com", "admin.pelluxai.com"]) {
      expect(customDomainTarget(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": host } }))).toBeNull();
    }
  });
  it("accepts a forwarded published-app address under pelluxai.app and refuses other Pellux names", () => {
    const forwardedTo = (host) => customDomainTarget(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": host } }));
    expect(forwardedTo("myapp.pelluxai.app")).toEqual({ host: "myapp.pelluxai.app", forwarded: true });
    for (const host of ["pelluxai.app", "www.pelluxai.app", "a.b.pelluxai.app", "ai.gateway.pelluxai.app", "myapp.pelluxai.com"]) expect(forwardedTo(host)).toBeNull();
  });
  it("accepts forwarded project addresses arriving on the primary pelluxai.app address", () => {
    const onApp = (host) => customDomainTarget(new Request("https://pelluxai.app/", { headers: { "x-custom-domain": host } }));
    expect(onApp("giftedone.pelluxai.app")).toEqual({ host: "giftedone.pelluxai.app", forwarded: true });
    expect(onApp("vibesave.xyz")).toEqual({ host: "vibesave.xyz", forwarded: true });
    for (const host of ["pelluxai.app", "www.pelluxai.app", "pelluxai.com", "admin.pelluxai.app.evil.com/x"]) expect(onApp(host)).toBeNull();
    expect(customDomainTarget(new Request("https://pelluxai.app/"))).toBeNull();
    expect(customDomainTarget(new Request("https://pelluxai.lovable.app/", { headers: { "x-custom-domain": "vibesave.xyz" } }))).toBeNull();
  });
  it("serves a published app on its pelluxai.app address in an isolated sandbox", async () => {
    const res = await serveCustomDomain(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": "myapp.pelluxai.app" } }));
    expect(res.status).toBe(200);
    expect(mocks.eq).toHaveBeenCalledWith("published_slug", "myapp");
    expect(res.headers.get("content-security-policy")).not.toContain("allow-same-origin");
  });
  it("ignores forwarding headers on a real custom domain", () => {
    expect(customDomainTarget(new Request("https://vibesave.xyz/", { headers: { "x-custom-domain": "nameydm.com" } }))).toEqual({ host: "vibesave.xyz", forwarded: false });
  });
  it("answers sitemap.xml and robots.txt with the project's own address, never the platform's", async () => {
    const sitemap = await serveCustomDomain(new Request("https://vibesave.xyz/sitemap.xml"));
    expect(sitemap.headers.get("content-type")).toContain("application/xml");
    const xml = await sitemap.text();
    expect(xml).toContain("<loc>https://vibesave.xyz/</loc>");
    expect(xml).not.toContain("pelluxai.com");
    mocks.files["robots.txt"] = "User-agent: *\nAllow: /\n\nSitemap: https://pelluxai.com/sitemap.xml\n";
    const robots = await (await serveCustomDomain(new Request("https://pelluxai.com/robots.txt", { headers: { "x-custom-domain": "vibesave.xyz" } }))).text();
    expect(robots).toBe("User-agent: *\nAllow: /\n\nSitemap: https://vibesave.xyz/sitemap.xml\n");
  });
  it("keeps forwarded pages isolated from Pellux accounts and shared caches", () => {
    expect(pageHeaders(true, true)["content-security-policy"]).not.toContain("allow-same-origin");
    expect(pageHeaders(true, true)["cache-control"]).toBe("no-store");
    expect(pageHeaders(true)["content-security-policy"]).toContain("allow-same-origin");
  });
  it("serves published verified project HTML with the proxy header", async () => {
    const response = await serveCustomDomain(new Request("https://pelluxai.com/", { headers: { "x-custom-domain": "vibesave.xyz" } }));
    expect(response?.status).toBe(200);
    expect(await response?.text()).toBe("<h1>VibeSave</h1>");
    expect(mocks.eq).toHaveBeenCalledWith("is_published", true);
    expect(mocks.eq).toHaveBeenCalledWith("custom_domain_verified", true);
  });
  it("does not intercept platform API calls", async () => {
    expect(await serveCustomDomain(new Request("https://pelluxai.com/api/public/project-auth", { headers: { "x-custom-domain": "vibesave.xyz" } }))).toBeNull();
  });
  it("serves a custom-domain manifest without redirecting installation to Pellux", async () => {
    mocks.manifest = JSON.stringify({ name: 'VibeSave', start_url: '/p/vibesave', icons: [{ src: 'https://pelluxai.com/icon.png', sizes: '512x512' }] });
    const response = await serveCustomDomain(new Request('https://pelluxai.com/manifest.webmanifest', { headers: { 'x-custom-domain': 'vibesave.xyz' } }));
    expect(response.headers.get('content-type')).toBe('application/manifest+json');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    const manifest = await response.json();
    expect(manifest.start_url).toBe('/'); expect(manifest.scope).toBe('/');
    expect(manifest.icons[0].sizes).toBe('512x512');
    const head = await serveCustomDomain(new Request('https://vibesave.xyz/manifest.webmanifest', { method: 'HEAD' }));
    expect(await head.text()).toBe('');
    mocks.manifest = null;
  });
  it("returns 404 rather than project HTML when no manifest exists", async () => {
    const response = await serveCustomDomain(new Request('https://vibesave.xyz/manifest.webmanifest'));
    expect(response.status).toBe(404);
  });
});