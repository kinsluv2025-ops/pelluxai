import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { api_key: "t".repeat(40), base_url: "a".repeat(32) } }) }) }) }) },
}));

const { ensureCustomHostname } = await import("./cloudflare-saas.server");

function mockCloudflare(fallbackStatus) {
  const calls = [];
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET" });
    const result = String(url).includes("fallback_origin") ? { origin: "pelluxai.com", status: fallbackStatus } : String(url).includes("?hostname=") ? [] : { hostname: "nameydm.com", status: "pending", ssl: { status: "pending_validation" } };
    return new Response(JSON.stringify({ success: true, errors: [], result }), { status: 200 });
  });
  return calls;
}

afterEach(() => vi.restoreAllMocks());

describe("Cloudflare custom hostnames", () => {
  it("never creates a hostname while the fallback origin is not active", async () => {
    const calls = mockCloudflare("pending_deployment");
    const r = await ensureCustomHostname("nameydm.com");
    expect(r.configured && r.result.ok).toBe(false);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
  it("creates the hostname once the fallback origin is active", async () => {
    const calls = mockCloudflare("active");
    const r = await ensureCustomHostname("nameydm.com");
    expect(r.configured && r.result.ok && r.result.data.hostname).toBe("nameydm.com");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });
});
