import { describe, expect, it, vi } from "vitest";
import { customDomainTarget, pageHeaders, serveCustomDomain } from "./custom-domain-host.server";

const mocks = vi.hoisted(() => ({ project: { id: "vibesave", custom_domain: "vibesave.xyz", custom_domain_verified: true }, eq: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table) {
      const query = {
        select: () => query, eq: (...args) => { mocks.eq(...args); return query; },
        in: () => query, limit: () => query,
        maybeSingle: async () => ({ data: table === "projects" ? mocks.project : { content: "<h1>VibeSave</h1>" } }),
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
  it("ignores forwarding headers on a real custom domain", () => {
    expect(customDomainTarget(new Request("https://vibesave.xyz/", { headers: { "x-custom-domain": "nameydm.com" } }))).toEqual({ host: "vibesave.xyz", forwarded: false });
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
});