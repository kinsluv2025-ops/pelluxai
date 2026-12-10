import { afterEach, describe, expect, it, vi } from "vitest";
import { gradeWorkerResponse, isCloudflareAccess } from "./domain-health";
import { checkDomain } from "./domain-health.server";

afterEach(() => vi.unstubAllGlobals());

function network(reply, address = "185.158.133.1") {
  const fetcher = vi.fn(async (url, init) => {
    if (String(url).startsWith("https://dns.google/resolve")) {
      const ns = new URL(url).searchParams.get("type") === "NS";
      return Response.json({ Answer: [{ type: ns ? 2 : 1, data: ns ? "ns.example.com." : address }] });
    }
    return reply(url, init);
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("custom-domain health checks", () => {
  it("flags a 200 Hello World Worker as broken", async () => {
    network(() => new Response("Hello World!"));
    const result = await checkDomain("vibesave.xyz");
    expect(result.checks.find(c => c.name === "Worker response")?.level).toBe("fail");
    expect(result.checks.find(c => c.name === "SSL")?.level).toBe("ok");
  });
  it("confirms the correct project rather than accepting any 200 page", () => {
    expect(gradeWorkerResponse(200, "Pellux homepage", null, "project-a").level).toBe("warn");
    expect(gradeWorkerResponse(200, "", "project-b", "project-a").level).toBe("fail");
    expect(gradeWorkerResponse(200, "", "project-a", "project-a").level).toBe("ok");
  });
  it("detects Cloudflare Access redirects without following the login URL", async () => {
    const fetcher = network(() => new Response(null, { status: 302, headers: { location: "https://cool-violet.cloudflareaccess.com/cdn-cgi/access/login?token=private" } }));
    const result = await checkDomain("vibesave.xyz");
    expect(result.checks.find(c => c.name === "Cloudflare Access")?.level).toBe("fail");
    expect(fetcher.mock.calls.filter(([url]) => String(url).includes("cloudflareaccess.com"))).toHaveLength(0);
    expect(JSON.stringify(result)).not.toContain("token=private");
  });
  it("detects a same-host Access login and an Access HTML page", () => {
    expect(isCloudflareAccess("https://nameydm.com/cdn-cgi/access/login")).toBe(true);
    expect(isCloudflareAccess("https://nameydm.com/", "<title>Sign in · Cloudflare Access</title>")).toBe(true);
    expect(isCloudflareAccess("https://nameydm.com/", "Sign in to YDM")).toBe(false);
  });
  it("does not follow unexpected off-host redirects", async () => {
    const fetcher = network(() => new Response(null, { status: 302, headers: { location: "https://other.example/" } }));
    expect((await checkDomain("nameydm.com")).checks.find(c => c.name === "Routing")?.level).toBe("fail");
    expect(fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://other.example"))).toHaveLength(0);
  });
  it("reports failed HTTPS separately from untested Access protection", async () => {
    network(() => { throw new Error("TLS handshake failed"); });
    const result = await checkDomain("nameydm.com");
    expect(result.checks.find(c => c.name === "SSL")?.level).toBe("fail");
    expect(result.checks.find(c => c.name === "Cloudflare Access")?.level).toBe("warn");
  });
  it("does not probe a private DNS destination", async () => {
    const fetcher = network(() => { throw new Error("Must not probe"); }, "127.0.0.1");
    const result = await checkDomain("nameydm.com");
    expect(result.checks.find(c => c.name === "SSL")?.level).toBe("warn");
    expect(fetcher.mock.calls.filter(([url]) => String(url).startsWith("https://nameydm.com"))).toHaveLength(0);
  });
  it("distinguishes an unavailable resolver from missing DNS records", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("DNS resolver unreachable")));
    const result = await checkDomain("vibesave.xyz");
    expect(result.checks.find(c => c.name === "DNS")?.level).toBe("warn");
  });
  it("uses HEAD only when a published project marker is available", async () => {
    const fetcher = network(() => new Response(null, { headers: { "x-pellux-project-id": "project-a" } }));
    await checkDomain("vibesave.xyz");
    expect(fetcher.mock.calls.filter(([url, init]) => String(url).startsWith("https://vibesave.xyz") && init.method !== "HEAD")).toHaveLength(0);
  });
});