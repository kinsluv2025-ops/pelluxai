import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { transform } from "sucrase";
import { upgradeVibeSaveCloudFiles, buildVibeSaveCloudClient, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud";

function download(fetchVideo) {
  const files=[{path:VIBESAVE_CLOUD_PATH,content:buildVibeSaveCloudClient()},{path:"src/App.tsx",content:"  const downloadVideo = async () => {};\n  const copyLink = async () => {};"}];
  const app=upgradeVibeSaveCloudFiles(files).find(f=>f.path==="src/App.tsx");
  const start=app.content.indexOf("  const downloadVideo");
  const end=app.content.indexOf("  const copyLink",start);
  const saves=[]; const errors=[]; const starts=[];
  const context={URL,Response,encodeURIComponent,tweet:{id:"123",text:"Real clip",media:["https://video.twimg.com/clip.mp4"]},downloadActive:{current:false},fetch:fetchVideo,
    setIsProcessing:()=>{},setError:(e)=>errors.push(e),setSuccessMessage:()=>{},setTimeout:()=>{},token:"project-session",backendUser:{id:"cloud-account"},
    window:{URL:{createObjectURL:()=>"blob:clip",revokeObjectURL:()=>{}}},document:{body:{appendChild:()=>{}},createElement:()=>({click:()=>starts.push("download"),remove:()=>{}})},
    cloudFetch:async(path,options)=>{saves.push(JSON.parse(options.body));return Response.json({success:true});},fetchBackendUser:async()=>{},fetchDownloadHistory:async()=>{}};
  vm.runInNewContext(transform(app.content.slice(start,end),{transforms:["typescript"]}).code+"\nthis.run=downloadVideo;",context);
  return {...context,saves,errors,starts};
}

describe("VibeSave Cloud download history",()=>{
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