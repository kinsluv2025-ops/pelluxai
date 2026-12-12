import { describe, expect, it } from "vitest";
import { handleVibeSaveFile } from "./vibesave-file.server";
const request = (url = "https://video.twimg.com/clip.mp4", id = "123") => new Request("https://pelluxai.com/api/public/vibesave-file?" + new URLSearchParams({url,id}));
describe("public X file delivery", () => {
  it.each(["http://video.twimg.com/clip.mp4", "https://video.twimg.com.evil.test/clip.mp4", "https://user:pass@video.twimg.com/clip.mp4", "https://127.0.0.1/clip.mp4", "https://video.twimg.com/clip.m3u8"])("rejects unsafe target %s", async url => {
    let calls=0;const response=await handleVibeSaveFile(request(url),async()=>{calls++;return new Response();});
    expect(response.status).toBe(400);expect(calls).toBe(0);
  });
  it("streams attachment bytes without forwarding browser headers", async()=>{
    const response=await handleVibeSaveFile(request(),async(url,options)=>{
      expect(options.redirect).toBe("manual");expect(options.headers).not.toHaveProperty("Referer");
      return new Response("video bytes",{headers:{"Content-Type":"video/mp4"}});
    });
    expect(response.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Disposition")).toBe('attachment; filename="vibesave-123.mp4"');expect(await response.text()).toBe("video bytes");
  });
  it("rejects off-host redirects",async()=>{
    let calls=0;const response=await handleVibeSaveFile(request(),async()=>{calls++;return new Response(null,{status:302,headers:{Location:"https://127.0.0.1/clip.mp4"}});});
    expect(response.status).toBe(503);expect(calls).toBe(1);
  });
  it("follows only validated same-host redirects",async()=>{
    let calls=0;const response=await handleVibeSaveFile(request(),async(url)=>{
      calls++;if(calls===1)return new Response(null,{status:302,headers:{Location:"/new.mp4"}});
      expect(url).toBe("https://video.twimg.com/new.mp4");return new Response("video",{headers:{"Content-Type":"video/mp4"}});
    });
    expect(response.status).toBe(200);expect(calls).toBe(2);
  });
  it("rejects unsafe attachment identifiers before fetching",async()=>{
    let calls=0;const response=await handleVibeSaveFile(request(undefined,'bad"name'),async()=>{calls++;return new Response();});
    expect(response.status).toBe(400);expect(calls).toBe(0);
  });
  it("handles provider failures and non-video responses",async()=>{
    expect((await handleVibeSaveFile(request(),async()=>new Response("error",{headers:{"Content-Type":"text/html"}}))).status).toBe(503);
    expect((await handleVibeSaveFile(request(),async()=>{throw new Error("private provider detail");})).status).toBe(503);
  });
});