import { describe, expect, it } from "bun:test";
import { deliverVideo, fetchVideoMedia } from "./video-delivery.server";

const jobId = "video_1234567890abcdef";
const request = () => new Request(`https://pelluxai.com/api/public/video/${jobId}?exp=9999999999&sig=valid`);

describe("revocable signed video delivery", () => {
  it("revokes a direct-provider generation link after deletion without another provider fetch", async () => {
    const id = "11111111-2222-4333-8444-555555555555";
    let saved = true;
    let fetches = 0;
    const dependencies = {
      verify: async () => true,
      isAvailable: async () => saved,
      fetchContent: async () => {
        fetches++;
        return new Response("provider clip", { headers: { "Content-Type": "video/mp4" } });
      },
    };
    const playback = new Request(`https://pelluxai.com/api/public/video/${id}?exp=9999999999&sig=valid`);
    const before = await deliverVideo(playback, id, dependencies);
    expect(before.status).toBe(200);
    expect(await before.text()).toBe("provider clip");
    saved = false;
    const after = await deliverVideo(playback, id, dependencies);
    expect(after.status).toBe(404);
    expect(fetches).toBe(1);
  });
  it("blocks the same signed link immediately after the video is deleted", async () => {
    let saved = true;
    let calls = 0;
    const dependencies = {
      verify: async () => true,
      isAvailable: async () => saved,
      fetchContent: async () => { calls++; return new Response("video bytes", { headers: { "Content-Type": "video/mp4" } }); },
    };
    const before = await deliverVideo(request(), jobId, dependencies);
    expect(before.status).toBe(200);
    expect(await before.text()).toBe("video bytes");
    expect(before.headers.get("Cache-Control")).toBe("private, no-store");
    expect(before.headers.get("Location")).toBeNull();
    saved = false;
    const after = await deliverVideo(request(), jobId, dependencies);
    expect(after.status).toBe(404);
    expect(after.headers.get("Cache-Control")).toBe("private, no-store");
    expect(calls).toBe(1);
  });

  it("rejects an invalid signature before looking up or fetching private video", async () => {
    let reads = 0;
    let fetches = 0;
    const response = await deliverVideo(request(), jobId, {
      verify: async () => false,
      isAvailable: async () => { reads++; return true; },
      fetchContent: async () => { fetches++; return new Response("private"); },
    });
    expect(response.status).toBe(404);
    expect(reads).toBe(0);
    expect(fetches).toBe(0);
  });

  it("fails closed when the saved-video check fails", async () => {
    let fetches = 0;
    const response = await deliverVideo(request(), jobId, {
      verify: async () => true,
      isAvailable: async () => { throw new Error("database unavailable"); },
      fetchContent: async () => { fetches++; return new Response("private"); },
    });
    expect(response.status).toBe(503);
    expect(fetches).toBe(0);
  });

  it("preserves partial video responses for seeking without exposing provider links", async () => {
    const response = await deliverVideo(request(), jobId, {
      verify: async () => true,
      isAvailable: async () => true,
      fetchContent: async () => new Response("part", { status: 206, headers: {
        "Content-Type": "video/mp4", "Content-Range": "bytes 0-3/100", "Accept-Ranges": "bytes",
        "Location": "https://provider.example/private-video", "Cache-Control": "public, max-age=600",
      } }),
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("Content-Range")).toBe("bytes 0-3/100");
    expect(response.headers.get("Location")).toBeNull();
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});

describe("private provider media streaming", () => {
  it("follows provider redirects privately and forwards seeking only, not credentials", async () => {
    const calls = [];
    const response = await fetchVideoMedia("https://provider.example/clip", new Request("https://pelluxai.com/video", {
      headers: { Range: "bytes=0-3", Authorization: "Bearer must-not-leak" },
    }), async (url, options) => {
      calls.push({ url: String(url), headers: new Headers(options?.headers), redirect: options?.redirect });
      return calls.length === 1
        ? new Response(null, { status: 302, headers: { Location: "https://media.example/clip.mp4" } })
        : new Response("part", { status: 206 });
    });
    expect(response.status).toBe(206);
    expect(calls.length).toBe(2);
    for (const call of calls) {
      expect(call.redirect).toBe("manual");
      expect(call.headers.get("Range")).toBe("bytes=0-3");
      expect(call.headers.get("Authorization")).toBeNull();
    }
  });
  it("rejects redirects to private network targets before fetching them", async () => {
    let calls = 0;
    const response = await fetchVideoMedia("https://provider.example/clip", request(), async () => {
      calls++;
      return new Response(null, { status: 302, headers: { Location: "https://127.0.0.1/private" } });
    });
    expect(response.status).toBe(404);
    expect(calls).toBe(1);
  });
});