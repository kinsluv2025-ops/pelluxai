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
  it("streams approved X Fastly MP4 videos and rejects other paths or cross-host redirects", async () => {
    const good = "https://fred-x.global.ssl.fastly.net/amplify_video/2135295319470485505/vid/avc1/480x854/KiJc--JEiHVv5PCU.mp4";
    const ok = await handleVibeSaveFile(request(good, "2135295342811730035"), async () => new Response("mp4bytes", { headers: { "Content-Type": "video/mp4" } }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Disposition")).toBe('attachment; filename="vibesave-2135295342811730035.mp4"');
    expect(await ok.text()).toBe("mp4bytes");
    for (const bad of ["https://fred-x.global.ssl.fastly.net/other/clip.mp4", "https://fred-x.global.ssl.fastly.net/amplify_video/../clip.mp4", "https://fred-x.global.ssl.fastly.net.evil.test/amplify_video/1.mp4"]) {
      let calls = 0;
      expect((await handleVibeSaveFile(request(bad), async () => { calls++; return new Response(); })).status).toBe(400);
      expect(calls).toBe(0);
    }
    let hops = 0;
    const redirected = await handleVibeSaveFile(request(good), async () => { hops++; return new Response(null, { status: 302, headers: { Location: "https://video.twimg.com/clip.mp4" } }); });
    expect(redirected.status).toBe(503);
    expect(hops).toBe(1);
  });
});
describe("public Tikmate file delivery", () => {
  const media="https://tikmate.app/download/safe-token/7717725464789372193.mp4";
  it("follows only the fixed Tikmate CDN and retains token and video id",async()=>{
    let calls=0;const response=await handleVibeSaveFile(request(media),async(url)=>{calls++;if(calls===1)return new Response(null,{status:302,headers:{Location:"https://wrath.nowmvideo.com:8443/download/safe-token/7717725464789372193.bin"}});expect(url).toBe("https://wrath.nowmvideo.com:8443/download/safe-token/7717725464789372193.bin");return new Response("video",{headers:{"Content-Type":"video/mp4"}})});
    expect(response.status).toBe(200);expect(await response.text()).toBe("video");expect(calls).toBe(2);
  });
  it.each(["https://tikmate.app/other.mp4","https://wrath.nowmvideo.com:8443/download/safe-token/7717725464789372193.bin","https://tikmate.app/download/../123.mp4"])("rejects unsafe initial target %s",async(url)=>{let calls=0;expect((await handleVibeSaveFile(request(url),async()=>{calls++;return new Response()})).status).toBe(400);expect(calls).toBe(0)});
  it.each(["https://127.0.0.1/video.bin","https://evil.nowmvideo.com:8443/download/safe-token/7717725464789372193.bin","https://wrath.nowmvideo.com:8443/download/other/7717725464789372193.bin","https://wrath.nowmvideo.com:8443/download/safe-token/999.bin","https://video.twimg.com/video.mp4"])("rejects redirect %s",async(url)=>{let calls=0;expect((await handleVibeSaveFile(request(media),async()=>{calls++;return new Response(null,{status:302,headers:{Location:url}})})).status).toBe(503);expect(calls).toBe(1)});
});

describe("social video attachment safeguards", () => {
  it.each(["https://v16.tiktokcdn.com/video.mp4", "https://v16m.tiktokcdn-us.com/video.mp4", "https://scontent.cdninstagram.com/video.mp4", "https://video.fbcdn.net/video.mp4", "https://cdn.instasave.website/?token=abc.def-ghi"])("streams approved media %s with social identifiers", async url => {
    const r = await handleVibeSaveFile(request(url, "h3k19a"), async () => new Response("video", { headers: { "Content-Type": "video/mp4" } }));
    expect(r.status).toBe(200); expect(r.headers.get("Content-Disposition")).toBe('attachment; filename="vibesave-h3k19a.mp4"'); expect(await r.text()).toBe("video");
  });
  it.each(["https://tiktokcdn.com.evil.test/video.mp4", "https://evilfbcdn.net/video.mp4", "https://127.0.0.1/video.mp4", "https://video.fbcdn.net:8443/video.mp4", "http://video.fbcdn.net/video.mp4", "https://user:pass@video.fbcdn.net/video.mp4", "https://video.fbcdn.net/settings", "https://cdn.instasave.website/?token=abc&url=https://localhost"])("rejects unsafe social address %s before fetching", async url => {
    let calls = 0; const r = await handleVibeSaveFile(request(url, "abc"), async () => { calls++; return new Response("private"); });
    expect(r.status).toBe(400); expect(calls).toBe(0);
  });
  it("refuses a social CDN redirect to another host", async () => {
    let calls = 0; const r = await handleVibeSaveFile(request("https://video.fbcdn.net/video.mp4", "abc"), async () => { calls++; return new Response(null, { status: 302, headers: { Location: "https://127.0.0.1/video.mp4" } }); });
    expect(r.status).toBe(503); expect(calls).toBe(1);
  });
});
