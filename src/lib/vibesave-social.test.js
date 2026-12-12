import { describe, expect, it } from "vitest";
import { socialPlatform, resolveSocialVideo, expandTikTok, instasaveLink } from "./vibesave-social.server";
describe("VibeSave other platforms", () => {
  it.each([["https://www.tiktok.com/@a/video/1","tiktok"],["https://www.instagram.com/reel/x/","instagram"],["https://fb.watch/x","facebook"]])("detects %s", (u,p) => expect(socialPlatform(u).platform).toBe(p));
  it.each(["https://evil.com/tiktok.com","https://youtu.be/abc","https://tiktok.com.evil.test/a"])("rejects %s", (u) => expect(() => socialPlatform(u)).toThrow());
  it("returns a TikTok video from the keyless service", async () => {
    const f = async () => Response.json({ code: 0, data: { id: "9", title: "Hi", play: "https://v.tikwm.com/a.mp4", author: { nickname: "N", unique_id: "n" } } });
    const r = await resolveSocialVideo("https://www.tiktok.com/@n/video/9", f);
    expect(r.media).toEqual(["https://v.tikwm.com/a.mp4"]);
  });
  it.each(["https://vm.tiktok.com/ZGd4VxyeQ/", "https://www.tiktok.com/@n/video/9"])("uses Tikmate for %s", async (url) => {
    const calls = [];
    const f = async (endpoint, init) => {
      calls.push(endpoint);
      expect(new URLSearchParams(init.body).get("url")).toBe(url);
      expect(init.redirect).toBe("manual");
      return Response.json({ success: true, id: "9", token: "safe_token-1", author_name: "N" });
    };
    const r = await resolveSocialVideo(url, f);
    expect(calls).toEqual(["https://api.tikmate.app/api/lookup"]);
    expect(r.media).toEqual(["https://tikmate.app/download/safe_token-1/9.mp4"]);
  });
  it.each(["error", "invalid", "http"])("falls back to Tikwm after Tikmate %s", async (failure) => {
    const f = async (endpoint) => {
      if (endpoint.includes("tikmate")) {
        if (failure === "error") throw new Error("Unavailable");
        return Response.json({ id: "9", token: "../evil" }, { status: failure === "http" ? 503 : 200 });
      }
      return Response.json({ code: 0, data: { id: "9", play: "https://v.tikwm.com/a.mp4" } });
    };
    expect((await resolveSocialVideo("https://www.tiktok.com/@n/video/9", f)).media).toEqual(["https://v.tikwm.com/a.mp4"]);
  });
  it("uses Cobalt when both TikTok services fail", async () => {
    const f = async (endpoint) => endpoint.includes("nichind")
      ? Response.json({ status: "tunnel", url: "https://media.example/video.mp4" })
      : Response.json({ error: "Unavailable" });
    expect((await resolveSocialVideo("https://www.tiktok.com/@n/video/9", f)).media).toEqual(["https://media.example/video.mp4"]);
  });
  it("never follows short-link redirects outside TikTok", async () => {
    const calls = [];
    const url = "https://vm.tiktok.com/ZGd4VxyeQ/";
    const f = async (endpoint) => { calls.push(endpoint); return new Response(null, { status: 302, headers: { location: "https://evil.test/" } }); };
    expect(await expandTikTok(url, f)).toBe(url);
    expect(calls).toEqual([url]);
  });
  it("reads the InstaSave video link from its HTML reply, skipping the thumbnail", () => {
    const raw = "x=\'<img\\x20src=\\x22https://cdn.instasave.website/?token=h.eyJmaWxlbmFtZSI6ImEuanBnIn0.s\\x22><a\\x20href=\\x22https://cdn.instasave.website/?token=h.eyJmaWxlbmFtZSI6ImEubXA0In0.s\\x22>\'";
    expect(instasaveLink(raw)).toBe("https://cdn.instasave.website/?token=h.eyJmaWxlbmFtZSI6ImEubXA0In0.s");
    expect(instasaveLink('<a href="https://evil.test/?token=h.eyJmaWxlbmFtZSI6ImEubXA0In0.s">')).toBeNull();
  });
});
