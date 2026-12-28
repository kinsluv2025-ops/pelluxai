import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { transform } from "sucrase";
import { buildVibeSaveCloudClient, hasVibeSaveCloud, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud";
import { compileProject } from "./browser-compiler";
import { canRead, canWrite } from "./app-data.server";

function client(windowOptions = {}, configStatuses = [], origin = "http://localhost:8080", blocked = [], drop = () => false) {
  const values = new Map();
  const requests = [];
  const saved = [];
  const user = { id: "cloud-account", email: "cloud@example.test", displayName: "Cloud User" };
  const context = { Response, JSON, Error, URL, navigator: windowOptions.navigator ?? { onLine: true }, setTimeout: (f) => setTimeout(f, 0), localStorage: {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k,v) => values.set(k,v), removeItem: (k) => values.delete(k),
  }, window: { prompt: () => null, ...windowOptions }, fetch: async (url, options) => {
    const body = JSON.parse(options.body); requests.push({ url, body, headers: options.headers });
    if (blocked.some((h) => url.startsWith(h)) || drop()) throw new TypeError("Failed to fetch");
    let data;
    if (url.endsWith("project-auth")) {
      if(body.action === "config" && configStatuses.length) {
        const status = configStatuses.shift();
        return Response.json({error:"Cloud unavailable"},{status});
      }
      data = body.action === "signup" || body.action === "signin" ? { user, token: "real-session" } : { user };
    } else if (url.endsWith("app-admin")) data = { isAdmin: false };
    else if (url.endsWith("vibesave-video")) data = {id:"123",media:["https://video.twimg.com/clip.mp4"]};
    else {
      const q=body.query;
      if(q.op==="insert") { saved.push({ ...q.values, id: "saved-row", created_at: "2026-11-24" }); data={data:[saved.at(-1)]}; }
      else data={data: q.table==="vibesave_downloads" ? saved.filter(r=>r.videoId) : saved.filter(r=>r.name)};
    }
    return new Response(JSON.stringify(data));
  } };
  const source = transform(buildVibeSaveCloudClient(), { transforms: ["typescript"] }).code.replace('import.meta.env.VITE_PELLUX_CLOUD_ORIGIN', origin === null ? '""' : JSON.stringify(origin)).replaceAll("export ", "");
  vm.runInNewContext(source+"\nthis.cloudFetch=cloudFetch",context);
  return { ...context, values, saved, requests };
}

describe("VibeSave real Cloud", () => {
  it("retries a dropped connection once, then succeeds", async () => {
    let drops = 1;
    const c = client({}, [], "https://pelluxai.app", [], () => drops-- > 0);
    expect((await c.cloudFetch("/api/health")).status).toBe(200);
    expect(c.requests.length).toBe(2);
  });
  it("keeps retrying the Cloud address, then names the blocker and the fix", async () => {
    const c = client({}, [], "https://pelluxai.app", ["https://pelluxai.app"]);
    const r = await c.cloudFetch("/api/health");
    expect(r.status).toBe(400);
    expect(c.requests).toHaveLength(3);
    expect((await r.json()).error).toMatch(/blocking pelluxai\.app.*ad blocker/);
  });
  it("never calls the retired addresses, which only redirect and so fail in browsers", async () => {
    for (const retired of [null, "https://pelluxai.com", "https://www.pelluxai.com", "https://pelluxai.lovable.app"]) {
      const c = client({}, [], retired);
      await c.cloudFetch("/api/auth/login", { body: JSON.stringify({ email: "cloud@example.test", password: "secret123" }) });
      expect(c.requests.length).toBeGreaterThan(0);
      for (const r of c.requests) expect(r.url.startsWith("https://pelluxai.app/api/public/")).toBe(true);
    }
  });
  it("falls back from a local address to the public one, sending the session as a header only there", async () => {
    const c = client({}, [], "http://localhost:8080", ["http://localhost:8080/api/public/project-fn"]);
    await c.cloudFetch("/api/auth/login", { body: JSON.stringify({ email: "cloud@example.test", password: "secret123" }) });
    const fn = c.requests.find((r) => r.url.startsWith("https://pelluxai.app/api/public/project-fn"));
    expect(fn.headers.Authorization).toBe("Bearer real-session");
    expect(fn.body.sessionToken).toBeUndefined();
    const local = c.requests.find((r) => r.url.startsWith("http://localhost:8080/api/public/project-fn"));
    expect(local.body.sessionToken).toBe("real-session");
    expect(local.headers.Authorization).toBeUndefined();
  });
  it("tells an offline visitor to turn on Wi-Fi or mobile data", async () => {
    const c = client({ navigator: { onLine: false } }, [], "https://pelluxai.app", ["https://pelluxai.app"]);
    const r = await c.cloudFetch("/api/health");
    expect((await r.json()).error).toMatch(/offline.*Wi-Fi or mobile data/);
  });
  it("routes protected preview-host requests to reachable public Cloud without changing local development", async () => {
    const preview = client({}, [], "https://id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app");
    expect((await preview.cloudFetch("/api/health")).status).toBe(200);
    expect(preview.requests[0].url).toBe("https://pelluxai.app/api/public/project-auth");
    const local = client();
    await local.cloudFetch("/api/health");
    expect(local.requests[0].url).toBe("http://localhost:8080/api/public/project-auth");
  });
  it("retries a temporary health failure but never masks an unknown project", async () => {
    const temporary=client({},[503]);
    expect((await temporary.cloudFetch("/api/health")).status).toBe(200);
    expect(temporary.requests).toHaveLength(2);
    const invalid=client({},[404]);
    expect((await invalid.cloudFetch("/api/health")).status).toBe(400);
    expect(invalid.requests).toHaveLength(1);
  });
  it("lets signed-out visitors look up videos and never saves a download merely for lookup", async () => {
    const c=client();
    expect((await c.cloudFetch("/api/tweets",{body:JSON.stringify({url:"https://x.com/example/status/123"})})).status).toBe(200);
    await c.cloudFetch("/api/auth/login",{body:JSON.stringify({email:"cloud@example.test",password:"password"})});
    const result=await c.cloudFetch("/api/tweets",{body:JSON.stringify({url:"https://x.com/example/status/123"})});
    expect((await result.json()).media).toEqual(["https://video.twimg.com/clip.mp4"]);
    expect(c.requests.filter(r=>r.url.endsWith("vibesave-video")).at(-1).body.sessionToken).toBe("real-session");
    expect(c.saved.filter(r=>r.videoId)).toHaveLength(0);
  });
  it("restores only its own session on opaque-page reload and clears it on sign-out", async () => {
    const first = client({origin:"null",name:""});
    await first.cloudFetch("/api/auth/login",{body:JSON.stringify({email:"cloud@example.test",password:"not-stored"})});
    expect(first.window.name).not.toContain("not-stored");
    const reload = client({origin:"null",name:first.window.name});
    expect([...reload.values.values()]).toEqual(["real-session"]);
    expect((await reload.cloudFetch("/api/auth/profile")).status).toBe(200);
    await reload.cloudFetch("/api/auth/logout");
    expect(reload.window.name).toBe("{}");
  });
  it("refuses new accounts without contacting Cloud, and signs in existing ones storing only the session", async () => {
    const c=client();
    const r=await c.cloudFetch("/api/auth/register",{body:JSON.stringify({email:"cloud@example.test",password:"not-stored",name:"Cloud User"})});
    expect(r.status).toBe(403);
    expect(c.requests).toHaveLength(0);
    const ok=await c.cloudFetch("/api/auth/login",{body:JSON.stringify({email:"cloud@example.test",password:"not-stored"})});
    expect(ok.status).toBe(200);
    expect((await ok.json()).user.isAdmin).toBe(false);
    expect(c.requests[0].body.action).toBe("signin");
    expect([...c.values.values()]).toEqual(["real-session"]);
  });
  it("saves and reads download history from Cloud, ignoring a forged user ID", async () => {
    const c=client();
    await c.cloudFetch("/api/auth/login",{body:JSON.stringify({email:"cloud@example.test",password:"password"})});
    const result=await c.cloudFetch("/api/downloads/increment",{body:JSON.stringify({userId:"another-account",videoId:"video-123",title:"Saved video"})});
    expect(result.status).toBe(200);
    const history=await (await c.cloudFetch("/api/downloads/history")).json();
    expect(history).toHaveLength(1);
    expect(history[0].userId).toBe("cloud-account");
    expect(history[0].videoId).toBe("video-123");
    expect((await (await c.cloudFetch("/api/auth/profile")).json()).downloads).toBe(1);
    expect(c.requests.filter(r=>r.url.endsWith("app-data")).every(r=>r.body.sessionToken==="real-session")).toBe(true);
  });
  it("gives signed-out visitors an empty history and rejects regular-user admin access", async () => {
    const c=client();
    expect(await (await c.cloudFetch("/api/downloads/history")).json()).toEqual([]);
    await c.cloudFetch("/api/auth/login",{body:JSON.stringify({email:"cloud@example.test",password:"password"})});
    expect((await c.cloudFetch("/api/admin/stats")).status).toBe(403);
    await c.cloudFetch("/api/auth/logout");
    expect((await c.cloudFetch("/api/auth/profile")).status).toBe(401);
  });
  it.each(["vibesave_profiles", "vibesave_downloads"])("keeps %s private under the server's account rules", (table) => {
    const row={id:"row",owner:"owner",data:{user_id:"owner",email:"private@example.test"}};
    expect(canRead(table,row,{accountId:null,isAdmin:false})).toBe(false);
    expect(canRead(table,row,{accountId:"other",isAdmin:false})).toBe(false);
    expect(canWrite(table,row,{accountId:"other",isAdmin:false})).toBe(false);
    expect(canRead(table,row,{accountId:"owner",isAdmin:false})).toBe(true);
  });
  it("turns off temporary preview data when the saved Cloud adapter is present", () => {
    const files=[{path:"src/main.tsx",content:'import "./lib/pellux-cloud";'},{path:VIBESAVE_CLOUD_PATH,content:buildVibeSaveCloudClient()}];
    expect(hasVibeSaveCloud(files)).toBe(true);
    const result=compileProject(files,{vibesaveDemo:true,cloudOrigin:"http://localhost:8080"});
    if("error" in result)throw new Error(result.error);
    expect(result.html).not.toContain("vibesave-preview-only");
    expect(result.html).toContain(encodeURIComponent("http://localhost:8080"));
  });
  it("keeps restored older adapters off protected preview hosts", () => {
    const host="https://id-preview--ab70373c-a874-4b08-b453-633e9087857c.lovable.app";
    const files=[{path:"src/main.tsx",content:'import "./lib/pellux-cloud";'},{path:VIBESAVE_CLOUD_PATH,content:'export const PELLUX_CLOUD_CONNECTED = true; export const base = import.meta.env.VITE_PELLUX_CLOUD_ORIGIN;'}];
    const result=compileProject(files,{cloudOrigin:host});
    if("error" in result)throw new Error(result.error);
    expect(result.html).toContain(encodeURIComponent("https://pelluxai.app"));
    expect(result.html).not.toContain(encodeURIComponent(host));
  });
});