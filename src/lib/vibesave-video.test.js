import { describe, expect, it } from "vitest";
import { resolveXVideo, xLookupDetail, xVideoId } from "./vibesave-video.server";

const FX = "https://api.fxtwitter.com/status/123";
const VX = "https://api.vxtwitter.com/i/status/123";
const CLIP = "https://video.twimg.com/clip.mp4";

describe("VibeSave public X videos", () => {
  it.each(["http://x.com/a/status/123", "https://localhost/status/123", "https://x.com.evil.test/a/status/123", "https://x.com@localhost/a/status/123", "https://x.com/a", "https://x.com:8443/a/status/123"])("rejects unsupported or unsafe URL %s", (url) => {
    expect(() => xVideoId(url)).toThrow();
  });
  it("resolves only a fixed endpoint and returns real video media", async () => {
    const called = [];
    const result = await resolveXVideo("https://x.com/example/status/123/video/1?s=20", async (url, options) => {
      called.push(url);
      expect(options.redirect).toBe("manual");
      expect(options.headers["User-Agent"]).toBe("PelluxVibeSave/1.0 (+https://pelluxai.com/p/vibesave)");
      return Response.json({ code: 200, tweet: { id: "123", text: "Actual video", author: { name: "Example", screen_name: "example" }, media: { videos: [{ url: CLIP }, { url: "https://localhost/private.mp4" }] } } });
    });
    expect(called).toEqual([FX]);
    expect(result.media).toEqual([CLIP]);
    expect(result.id).toBe("123");
  });
  it("never substitutes a sample when the post has no video", async () => {
    await expect(resolveXVideo("https://twitter.com/example/status/123", async () => Response.json({ code: 200, tweet: { id: "123", text: "Text", author: { name: "Example", screen_name: "example" } } }))).rejects.toThrow("No downloadable video");
  });
  it("handles provider failure without claiming a connection or successful download", async () => {
    await expect(resolveXVideo("https://x.com/example/status/123", async () => new Response("failed", { status: 502 }))).rejects.toThrow("temporarily unavailable");
  });
  it("refuses provider redirects instead of fetching an unapproved address", async () => {
    await expect(resolveXVideo("https://x.com/example/status/123", async () => new Response(null, { status: 302, headers: { Location: "https://localhost/private" } }))).rejects.toThrow("temporarily unavailable");
  });
  it("accepts X Fastly video URLs under X video folders and rejects other paths on that host", async () => {
    const good = "https://fred-x.global.ssl.fastly.net/amplify_video/2135295319470485505/vid/avc1/480x854/KiJc--JEiHVv5PCU.mp4";
    const result = await resolveXVideo("https://x.com/akali45200/status/2135295342811730035?s=46&t=I-T46DX_n7tiwBO5t22UZg", async () =>
      Response.json({
        code: 200,
        tweet: {
          id: "2135295342811730035", text: "Clip", author: { name: "Ali Ak", screen_name: "akali45200" },
          media: { videos: [{ url: good }, { url: "https://fred-x.global.ssl.fastly.net/other/clip.mp4" }, { url: "https://fred-x.global.ssl.fastly.net/amplify_video/1/clip.m3u8" }] },
        },
      }),
    );
    expect(result.media).toEqual([good]);
    expect(result.id).toBe("2135295342811730035");
  });
  it("falls back to the backup provider when the first one is down", async () => {
    const called = [];
    const result = await resolveXVideo("https://x.com/example/status/123", async (url) => {
      called.push(url);
      if (url === FX) return new Response("failed", { status: 502 });
      return Response.json({ text: "Backup clip", user_name: "Example", user_screen_name: "example", mediaURLs: [CLIP, "https://localhost/private.mp4"] });
    });
    expect(called).toEqual([FX, VX]);
    expect(result.media).toEqual([CLIP]);
    expect(result.author).toBe("Example");
    expect(result.username).toBe("example");
  });
  it("keeps working when the first provider answers with an unreadable body", async () => {
    const result = await resolveXVideo("https://x.com/example/status/123", async (url) =>
      url === FX ? new Response("<html>oops</html>", { status: 200, headers: { "Content-Type": "text/html" } })
        : Response.json({ text: "Backup clip", user_name: "Example", user_screen_name: "example", mediaURLs: [CLIP] }),
    );
    expect(result.media).toEqual([CLIP]);
  });
  it("reports a post every provider says is missing", async () => {
    await expect(resolveXVideo("https://x.com/example/status/123", async (url) =>
      url === FX ? Response.json({ code: 404, message: "NOT_FOUND", tweet: null })
        : new Response("<html>Failed to scan your link!</html>", { status: 200, headers: { "Content-Type": "text/html" } }),
    )).rejects.toThrow("This post is unavailable");
  });
  it("keeps the technical reason for owner analytics while visitors see the friendly message", async () => {
    const error = await resolveXVideo("https://x.com/example/status/123", async () => new Response("failed", { status: 502 })).then(() => null, (e) => e);
    expect(error.message).toBe("The video lookup service is temporarily unavailable. Try again shortly.");
    expect(xLookupDetail(error)).toContain("fxtwitter: HTTP 502");
    expect(xLookupDetail(error)).toContain("vxtwitter: HTTP 502");
  });
});
