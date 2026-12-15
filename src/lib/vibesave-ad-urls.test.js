import { afterEach, describe, expect, it, vi } from "vitest";
import { checkAdConfigurationOnline, checkAdConfigurationOnlineDetailed } from "./vibesave-ad-urls.server";
import { adSaveBlocker } from "./vibesave-ads";

const base = {
  id: "hilltopads",
  name: "HilltopAds",
  publisherId: "",
  verificationTag: "",
  snippet: '<script>const s=document.createElement("script");s.src="//cdn.example/ad.js";</script>',
  placements: ["home"],
  display: "background",
};

function mockNetwork(script = 'window.adConfig={type:"popunder"};', status = 200) {
  const fetcher = vi.fn(async (url) => {
    if (String(url).startsWith("https://dns.google/resolve")) {
      const type = new URL(url).searchParams.get("type");
      return Response.json({ Status: 0, Answer: [{ type: type === "A" ? 1 : 28, data: type === "A" ? "104.21.8.8" : "2606:4700::6811:808" }] });
    }
    return new Response(script, { status, headers: { "content-type": "application/javascript" } });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("VibeSave online ad script checks", () => {
  it("detects a Popunder from the downloaded provider script and accepts its reachable URL", async () => {
    mockNetwork();
    const checks = await checkAdConfigurationOnline({ networks: [base], verification: "", adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-format-detected", level: "pass", message: expect.stringContaining("Popunder") }));
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-url-reachable", level: "pass" }));
  });

  it("returns the detected format needed for a safe Admin preview", async () => {
    mockNetwork('window.adConfig={type:"in-page-push"};');
    const result = await checkAdConfigurationOnlineDetailed({ networks: [{ ...base, display: "inpage" }], verification: "", adsTxt: "" });
    expect(result.formats).toEqual({ hilltopads: "inpage" });
    expect(result.checks).toContainEqual(expect.objectContaining({ code: "ad-format-detected", level: "pass" }));
  });

  it("detects In-Page Push and flags a Popunder display mismatch", async () => {
    mockNetwork('window.adConfig={type:"in-page-push"};');
    const checks = await checkAdConfigurationOnline({ networks: [base], verification: "", adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-format-detected", message: expect.stringContaining("In-Page Push") }));
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-format-mismatch", level: "error" }));
  });

  it("detects a Banner and accepts a matching visible placement", async () => {
    mockNetwork('window.adConfig={type:"banner"};');
    const checks = await checkAdConfigurationOnline({ networks: [{ ...base, display: "banner" }], verification: "", adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-format-detected", message: expect.stringContaining("Banner") }));
    expect(checks.some((check) => check.code === "ad-format-mismatch")).toBe(false);
  });

  it("warns with the provider status when a provider refuses the automated check, without blocking the save", async () => {
    for (const status of [403, 404]) {
      mockNetwork("refused", status);
      const checks = await checkAdConfigurationOnline({ networks: [base], verification: "", adsTxt: "" });
      expect(checks).toContainEqual(expect.objectContaining({ code: "ad-url-refused", level: "warning", networkId: "hilltopads", message: expect.stringContaining(`HTTP ${status}`) }));
      expect(adSaveBlocker(checks, ["hilltopads"])).toBeUndefined();
      expect(checks.some((check) => check.code === "configuration-valid")).toBe(false);
    }
  });

  it("does not fetch a hostname resolving to a private address", async () => {
    const fetcher = vi.fn(async (url) => Response.json({ Status: 0, Answer: [{ type: 1, data: "127.0.0.1" }] }));
    vi.stubGlobal("fetch", fetcher);
    const checks = await checkAdConfigurationOnline({ networks: [base], verification: "", adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-url-unreachable", level: "error", message: expect.stringContaining("private") }));
    expect(fetcher.mock.calls.filter(([url]) => String(url) === "https://cdn.example/ad.js")).toHaveLength(0);
  });

  it("validates redirect destinations before following them", async () => {
    const fetcher = vi.fn(async (url) => {
      const value = String(url);
      if (value.startsWith("https://dns.google/resolve")) {
        const host = new URL(value).searchParams.get("name");
        const type = new URL(value).searchParams.get("type");
        return Response.json({ Status: 0, Answer: [{ type: type === "A" ? 1 : 28, data: type === "A" ? host === "cdn.example" ? "104.21.8.8" : "10.0.0.8" : "2606:4700::6811:808" }] });
      }
      return new Response(null, { status: 302, headers: { location: "https://private.example/steal" } });
    });
    vi.stubGlobal("fetch", fetcher);
    const checks = await checkAdConfigurationOnline({ networks: [base], verification: "", adsTxt: "" });
    expect(checks).toContainEqual(expect.objectContaining({ code: "ad-url-unreachable", level: "error" }));
    expect(fetcher.mock.calls.some(([url]) => String(url) === "https://private.example/steal")).toBe(false);
  });
});
