import { describe, expect, it } from "bun:test";
import { deliverVideo } from "./video-delivery.server";

const jobId = "video_1234567890abcdef";
const request = () => new Request(`https://pelluxai.com/api/public/video/${jobId}?exp=9999999999&sig=valid`);

describe("revocable signed video delivery", () => {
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