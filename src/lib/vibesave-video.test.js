import { describe, expect, it } from "vitest";
import { resolveXVideo, xVideoId } from "./vibesave-video.server";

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
      return Response.json({ code: 200, tweet: { id: "123", text: "Actual video", author: { name: "Example", screen_name: "example" }, media: { videos: [{ url: "https://video.twimg.com/clip.mp4" }, { url: "https://localhost/private.mp4" }] } } });
    });
    expect(called).toEqual(["https://api.fxtwitter.com/status/123"]);
    expect(result.media).toEqual(["https://video.twimg.com/clip.mp4"]);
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
});