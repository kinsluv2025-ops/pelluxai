import { supportedSocialAttachment } from "./vibesave-file.server";
import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { transform } from "sucrase";
import { upgradeVibeSaveCloudFiles, buildVibeSaveCloudClient, VIBESAVE_CLOUD_PATH, VIBESAVE_SAVER_PATH } from "./vibesave-cloud";

const saverSource = readFileSync(new URL("../project-templates/vibesave/video-saver.tsx.txt", import.meta.url), "utf8");
function loadSaver() {
  const code = transform(saverSource, { transforms: ["typescript", "jsx", "imports"] }).code;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), URL, File, encodeURIComponent, Number });
  return module.exports;
}
const saver = loadSaver();
const stream = (parts, headers = {}) => new Response(new ReadableStream({ start(c) { parts.forEach((p) => c.enqueue(new TextEncoder().encode(p))); c.close(); } }), { headers });

describe("VibeSave in-page video saving", () => {
  it("reports progress while the video downloads into the page", async () => {
    const progress = [];
    const file = await saver.fetchVideoFile("https://cdn.example.com/clip.mp4", "123", (r, t) => progress.push([r, t]), async () => stream(["abc", "defgh"], { "content-length": "8", "content-type": "video/mp4" }));
    expect(file.name).toBe("vibesave-123.mp4");
    expect(file.size).toBe(8);
    expect(progress.at(-1)).toEqual([8, 8]);
    expect(progress.some(([r]) => r === 3)).toBe(true);
  });
  it("downloads without sending a referrer", async () => {
    const seen = [];
    await saver.fetchVideoFile("https://cdn.example.com/clip.mp4", "1", () => {}, async (u, o) => { seen.push(o.referrerPolicy); return stream(["x"]); });
    expect(seen).toEqual(["no-referrer"]);
  });
  it("retries X videos through the VibeSave file service when X refuses", async () => {
    const urls = [];
    const file = await saver.fetchVideoFile("https://video.twimg.com/a/clip.mp4", "77", () => {}, async (u) => { urls.push(u); return urls.length === 1 ? new Response("no", { status: 403 }) : stream(["video"]); });
    expect(urls[1]).toBe("/api/public/vibesave-file?url=" + encodeURIComponent("https://video.twimg.com/a/clip.mp4") + "&id=77");
    expect(file.size).toBe(5);
    expect(file.type).toBe("video/mp4");
  });
  it("keeps attachment downloads on the visitor's current domain", () => {
    const path = saver.videoSources("https://video.twimg.com/a/clip.mp4", "77")[1];
    expect(new URL(path, "https://vibesave.xyz/").origin).toBe("https://vibesave.xyz");
    expect(new URL(path, "https://pelluxai.com/p/vibesave").origin).toBe("https://pelluxai.com");
  });
  it("keeps a binary attachment shareable as an MP4 for Photos", async () => {
    const file = await saver.fetchVideoFile("https://video.twimg.com/a/clip.mp4", "77", () => {}, async () => stream(["video"], { "content-type": "application/octet-stream" }));
    expect(file.type).toBe("video/mp4");
    expect(file.name).toBe("vibesave-77.mp4");
  });
  it("never uses the file service for other sites", () => {
    expect(saver.videoSources("https://cdn.example.com/clip.mp4", "1")).toHaveLength(1);
  });
  it("explains each failure", async () => {
    await expect(saver.fetchVideoFile("https://cdn.example.com/c.mp4", "1", () => {}, async () => new Response("", { status: 404 }))).rejects.toThrow(saver.SAVE_ERRORS.unavailable);
    await expect(saver.fetchVideoFile("https://cdn.example.com/c.mp4", "1", () => {}, async () => stream([]))).rejects.toThrow(saver.SAVE_ERRORS.empty);
    await expect(saver.fetchVideoFile("https://cdn.example.com/c.mp4", "1", () => {}, async () => { throw new TypeError("Failed to fetch"); })).rejects.toThrow(saver.SAVE_ERRORS.network);
    await expect(saver.fetchVideoFile("https://cdn.example.com/c.mp4", "1", () => {}, async () => stream(["x"]), false)).rejects.toThrow(saver.SAVE_ERRORS.offline);
  });
  it("keeps memory saves in-page and opens Apple attachments separately", () => {
    const links = [];
    const document = { createElement: () => { const l = { style: {}, click() { l.clicked = true; }, remove() {} }; links.push(l); return l; }, body: { appendChild() {} } };
    const code = transform(saverSource, { transforms: ["typescript", "jsx", "imports"] }).code;
    const module = { exports: {} };
    vm.runInNewContext(code, { module, exports: module.exports, require: () => ({}), document });
    expect(module.exports.saveFileToDevice({ name: "vibesave-1.mp4" }, "blob:x", false)).toBe(true);
    expect(links[0].clicked).toBe(true);
    expect(links[0].download).toBe("vibesave-1.mp4");
    expect(links[0].target).toBeUndefined();
    // iPhone/iPad never open an in-memory link, which shows a black, unplayable screen.
    expect(module.exports.saveFileToDevice({ name: "vibesave-1.mp4" }, "blob:x", true)).toBe(false);
    expect(links.length).toBe(1);
    module.exports.openAttachment("https://pelluxai.com/api/public/vibesave-file?id=1");
    expect(links[1].href.startsWith("blob:")).toBe(false);
    expect(links[1].download).toBeUndefined();
    expect(links[1].target).toBe("_blank");
    expect(links[1].rel).toBe("noopener noreferrer");
    expect(links[1].clicked).toBe(true);
  });
  it("detects iPhone and iPad (including desktop-mode iPad) only", () => {
    expect(saver.isAppleMobile({ userAgent: "iPhone", platform: "iPhone" })).toBe(true);
    expect(saver.isAppleMobile({ userAgent: "Mac", platform: "MacIntel", maxTouchPoints: 5 })).toBe(true);
    expect(saver.isAppleMobile({ userAgent: "Mac", platform: "MacIntel", maxTouchPoints: 0 })).toBe(false);
    expect(saver.isAppleMobile({ userAgent: "Android", platform: "Linux" })).toBe(false);
    expect(saver.isAppleMobile({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", platform: "", maxTouchPoints: 5 })).toBe(true);
  });
});

function handler(start) {
  const files = [{ path: VIBESAVE_CLOUD_PATH, content: buildVibeSaveCloudClient() }, { path: "src/App.tsx", content: "  const downloadVideo = async () => {};\n  const copyLink = async () => {};" }];
  const upgraded = upgradeVibeSaveCloudFiles(files);
  const app = upgraded.find((f) => f.path === "src/App.tsx");
  const s = app.content.indexOf("  const downloadVideo"), e = app.content.indexOf("  const copyLink", s);
  const saves = [];
  const context = { tweet: { id: "123", text: "Real clip", media: ["https://video.twimg.com/clip.mp4"] }, downloadActive: { current: false }, videoSaver: { start },
    setError() {}, setSuccessMessage() {}, token: "t", backendUser: { id: "u" }, localStorage: { getItem: () => null },
    cloudFetch: async (p, o) => { saves.push(JSON.parse(o.body)); return Response.json({ success: true }); }, fetchBackendUser: async () => {}, fetchDownloadHistory: async () => {} };
  vm.runInNewContext(transform(app.content.slice(s, e), { transforms: ["typescript"] }).code + "\nthis.run=downloadVideo;", context);
  return { ...context, saves, upgraded };
}

describe("VibeSave download history", () => {
  it("ships the saver with the upgraded app", () => {
    expect(handler(async () => null).upgraded.some((f) => f.path === VIBESAVE_SAVER_PATH)).toBe(true);
  });
  it("records history only after the video arrives", async () => {
    const ok = handler(async () => ({ size: 5 })); await ok.run(); expect(ok.saves).toHaveLength(1);
    const failed = handler(async () => null); await failed.run(); expect(failed.saves).toHaveLength(0);
  });
  it("records exactly one download for overlapping taps", async () => {
    let finish; const c = handler(() => new Promise((r) => { finish = r; }));
    const first = c.run(); await c.run(); finish({ size: 5 }); await first;
    expect(c.saves).toHaveLength(1);
    expect(c.saves[0].videoId).toBe("123");
  });
});

it("retries Tikmate CORS failures through the restricted attachment service",async()=>{
 const media="https://tikmate.app/download/token/123.mp4", seen=[];
 const file=await saver.fetchVideoFile(media,"123",()=>{},async(url)=>{seen.push(url);if(seen.length===1)throw new TypeError("CORS blocked");return stream(["complete video"],{"content-type":"application/octet-stream"})});
 expect(seen[1]).toBe("/api/public/vibesave-file?url="+encodeURIComponent(media)+"&id=123");expect(file.size).toBe(14);expect(file.type).toBe("video/mp4");
});

it.each(["https://v16.tiktokcdn.com/video.mp4", "https://video.fbcdn.net/video.mp4", "https://scontent.cdninstagram.com/video.mp4", "https://cdn.instasave.website/?token=abc.def", "https://tiktokcdn.com.evil.test/video.mp4", "https://video.fbcdn.net:8443/video.mp4", "http://video.fbcdn.net/video.mp4"])("matches browser save availability to server permission for %s", url => {
  const permitted = supportedSocialAttachment(new URL(url));
  expect(saver.supportedSocialAttachment(new URL(url))).toBe(permitted);
  expect(saver.videoSources(url, "abc")).toHaveLength(permitted ? 2 : 1);
});
it("retries Facebook CORS failures through its attachment without changing the social id", async () => {
  const seen = []; const url = "https://video.fbcdn.net/video.mp4";
  const file = await saver.fetchVideoFile(url, "h3k19a", () => {}, async u => { seen.push(u); if (seen.length === 1) throw new TypeError("CORS"); return stream(["complete video"]); });
  expect(seen[1]).toBe("/api/public/vibesave-file?url=" + encodeURIComponent(url) + "&id=h3k19a"); expect(file.size).toBe(14);
});
it("retries X Fastly video URLs through the attachment service and ignores non-video paths", async () => {
  const good = "https://fred-x.global.ssl.fastly.net/amplify_video/2135295319470485505/vid/avc1/480x854/KiJc--JEiHVv5PCU.mp4";
  const seen = [];
  const file = await saver.fetchVideoFile(good, "2135295342811730035", () => {}, async (u) => { seen.push(u); return seen.length === 1 ? new Response("no", { status: 403 }) : stream(["video"]); });
  expect(seen[1]).toBe("/api/public/vibesave-file?url=" + encodeURIComponent(good) + "&id=2135295342811730035");
  expect(file.size).toBe(5);
  expect(saver.videoSources("https://fred-x.global.ssl.fastly.net/other/clip.mp4", "1")).toHaveLength(1);
});
