import { describe, expect, it } from "vitest";
import { socialPlatform, resolveSocialVideo } from "./vibesave-social.server";
describe("VibeSave other platforms", () => {
  it.each([["https://www.tiktok.com/@a/video/1","tiktok"],["https://youtu.be/abc","youtube"],["https://www.instagram.com/reel/x/","instagram"],["https://fb.watch/x","facebook"]])("detects %s", (u,p) => expect(socialPlatform(u).platform).toBe(p));
  it.each(["https://evil.com/tiktok.com","http://youtube.com/x","https://tiktok.com.evil.test/a"])("rejects %s", (u) => expect(() => socialPlatform(u)).toThrow());
  it("returns a TikTok video from the keyless service", async () => {
    const f = async () => Response.json({ code: 0, data: { id: "9", title: "Hi", play: "https://v.tikwm.com/a.mp4", author: { nickname: "N", unique_id: "n" } } });
    const r = await resolveSocialVideo("https://www.tiktok.com/@n/video/9", f);
    expect(r.media).toEqual(["https://v.tikwm.com/a.mp4"]);
  });
});
