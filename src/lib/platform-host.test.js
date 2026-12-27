import { beforeEach, describe, expect, it, vi } from "vitest";
import server from "../server";

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), custom: vi.fn() }));
vi.mock("./error-capture", () => ({ consumeLastCapturedError: () => null, isConnectionAbort: () => false }));
vi.mock("./error-page", () => ({ renderErrorPage: () => "Error" }));
vi.mock("./custom-domain-host.server", () => ({ serveCustomDomain: mocks.custom }));
vi.mock("./background.server", () => ({ requestCtx: { run: (_ctx, fn) => fn() } }));
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: mocks.fetch } }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.custom.mockResolvedValue(null);
  mocks.fetch.mockResolvedValue(new Response("Pellux AI", { status: 200 }));
});

describe("platform host redirect regression", () => {
  it.each(["/", "/build", "/build?tab=projects"])("serves pelluxai.app%s without a host redirect", async (path) => {
    const url = `https://pelluxai.app${path}`;
    const response = await server.fetch(new Request(url), {}, {});
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.fetch.mock.calls[0][0].url).toBe(url);
  });

  it.each(["GET", "HEAD", "POST"])("does not add a %s redirect on either platform domain", async (method) => {
    for (const host of ["pelluxai.app", "www.pelluxai.app", "pelluxai.com"]) {
      const response = await server.fetch(new Request(`https://${host}/build`, { method }), {}, {});
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("preserves custom-domain path forwarding without redirecting the primary host", async () => {
    const response = await server.fetch(new Request("https://pelluxai.com/__cd/pelluxai.app/build?tab=projects"), {}, {});
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    const forwarded = mocks.custom.mock.calls[0][0];
    expect(new URL(forwarded.url).pathname).toBe("/build");
    expect(new URL(forwarded.url).search).toBe("?tab=projects");
    expect(forwarded.headers.get("x-custom-domain")).toBe("pelluxai.app");
  });

  it("restores a forwarded project address that arrives on pelluxai.app", async () => {
    const response = await server.fetch(new Request("https://pelluxai.app/__cd/giftedone.pelluxai.app/admin?x=1"), {}, {});
    expect(response.headers.get("location")).toBeNull();
    const forwarded = mocks.custom.mock.calls[0][0];
    expect(new URL(forwarded.url).pathname).toBe("/admin");
    expect(forwarded.headers.get("x-custom-domain")).toBe("giftedone.pelluxai.app");
  });
});