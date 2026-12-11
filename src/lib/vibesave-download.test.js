import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { transform } from "sucrase";
import { upgradeVibeSaveCloudFiles, buildVibeSaveCloudClient, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud";

function download(fetchVideo, navigator = { userAgent: "Chrome", platform: "Linux", maxTouchPoints: 0 }, askSafariHelp = true) {
  const files=[{path:VIBESAVE_CLOUD_PATH,content:buildVibeSaveCloudClient()},{path:"src/App.tsx",content:"  const downloadVideo = async () => {};\n  const copyLink = async () => {};"}];
  const app=upgradeVibeSaveCloudFiles(files).find(f=>f.path==="src/App.tsx");
  const start=app.content.indexOf("  const downloadVideo");
  const end=app.content.indexOf("  const copyLink",start);
  const saves=[]; const errors=[]; const starts=[]; const links=[]; const messages=[]; const help=[];
  const context={askSafariHelp,URL,Response,encodeURIComponent,navigator,tweet:{id:"123",text:"Real clip",media:["https://video.twimg.com/clip.mp4"]},downloadActive:{current:false},fetch:fetchVideo,
    setIsProcessing:()=>{},setSafariSaveHelp:(state)=>help.push(state),setError:(e)=>errors.push(e),setSuccessMessage:(m)=>messages.push(m),setTimeout:()=>{},token:"project-session",backendUser:{id:"cloud-account"},
    window:{URL:{createObjectURL:()=>"blob:clip",revokeObjectURL:()=>{}}},document:{body:{appendChild:()=>{}},createElement:()=>{const link={click:()=>starts.push("download"),remove:()=>{}};links.push(link);return link;}},
    cloudFetch:async(path,options)=>{saves.push(JSON.parse(options.body));return Response.json({success:true});},fetchBackendUser:async()=>{},fetchDownloadHistory:async()=>{}};
  vm.runInNewContext(transform(app.content.slice(start,end),{transforms:["typescript"]}).code+"\nthis.run=downloadVideo;",context);
  return {...context,saves,errors,starts,links,messages,help};
}

describe("VibeSave Cloud download history",()=>{
  it("skips the iPhone save-help prompt when the visitor turned it off",async()=>{
    const c=download(()=>{throw new Error("no blob");},{ userAgent: "Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari", platform: "iPhone", maxTouchPoints: 5 },false);
    c.run();
    expect(c.starts).toHaveLength(1);
    expect(c.help).not.toContain("check");
  });
  it.each([
    { userAgent: "Mozilla/5.0 (iPhone) Version/18.0 Mobile Safari", platform: "iPhone", maxTouchPoints: 5 },
    { userAgent: "Mozilla/5.0 (Macintosh) Version/18.0 Safari", platform: "MacIntel", maxTouchPoints: 5 },
  ])("hands iPhone and desktop-mode iPad attachments off before any await: %j",async(navigator)=>{
    const c=download(()=>{throw new Error("Must not fetch a blob on iOS");},navigator);
    const pending=c.run();
    expect(c.starts).toHaveLength(1);
    expect(c.help).toEqual(["idle", "check"]);
    expect(c.links[0].href).toContain("/api/public/vibesave-file?url=");
    expect(c.links[0].target).toBe("_blank");
    expect(c.links[0].rel).toBe("noopener noreferrer");
    expect(c.links[0].referrerPolicy).toBe("no-referrer");
    await pending;
    expect(c.saves).toHaveLength(1);
    expect(c.messages.at(-1)).toContain("Download requested");
    expect(c.messages.at(-1)).toContain("Save to Files");
    expect(c.errors.filter(Boolean)).toEqual([]);
  });
  it("keeps desktop Safari on the existing blob download path",async()=>{
    let fetched=false;
    const c=download(async()=>{fetched=true;return new Response("video");},{userAgent:"Safari",platform:"MacIntel",maxTouchPoints:0});
    await c.run();expect(fetched).toBe(true);expect(c.links[0].href).toBe("blob:clip");expect(c.help).toEqual(["idle"]);
  });
  it("omits referrers for direct downloads",async()=>{
    const c=download(async(url,options)=>{expect(options.referrerPolicy).toBe("no-referrer");return new Response("video");});
    await c.run();expect(c.starts).toHaveLength(1);
  });
  it("retries blocked X files through the restricted file endpoint",async()=>{
    const calls=[];
    const c=download(async(url,options)=>{calls.push(url);expect(options.referrerPolicy).toBe("no-referrer");if(calls.length===1)throw new TypeError("blocked");return new Response("video");});
    await c.run();expect(calls[1]).toContain("/api/public/vibesave-file?url=");expect(c.starts).toHaveLength(1);expect(c.saves).toHaveLength(1);
  });
  it("does not record failed downloads",async()=>{
    const c=download(async()=>new Response("gone",{status:404}));await c.run();
    expect(c.saves).toHaveLength(0);expect(c.starts).toHaveLength(0);expect(c.errors.some(e=>e.includes("unavailable"))).toBe(true);
  });
  it("starts and records exactly one download for overlapping clicks",async()=>{
    let finish;
    const c=download(()=>new Promise(resolve=>{finish=resolve;}));
    const first=c.run();await c.run();finish(new Response("real video bytes"));await first;
    expect(c.starts).toHaveLength(1);expect(c.saves).toHaveLength(1);expect(c.saves[0].videoId).toBe("123");
    expect(c.saves[0].url).toBe("https://video.twimg.com/clip.mp4");
  });
});