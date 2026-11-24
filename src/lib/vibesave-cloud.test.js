import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { transform } from "sucrase";
import { buildVibeSaveCloudClient, hasVibeSaveCloud, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud";
import { compileProject } from "./browser-compiler";
import { canRead, canWrite } from "./app-data.server";

function client(windowOptions = {}) {
  const values = new Map();
  const requests = [];
  const saved = [];
  const user = { id: "cloud-account", email: "cloud@example.test", displayName: "Cloud User" };
  const context = { Response, JSON, Error, localStorage: {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k,v) => values.set(k,v), removeItem: (k) => values.delete(k),
  }, window: { prompt: () => null, ...windowOptions }, fetch: async (url, options) => {
    const body = JSON.parse(options.body); requests.push({ url, body, headers: options.headers });
    let data;
    if (url.endsWith("project-auth")) {
      data = body.action === "signup" || body.action === "signin" ? { user, token: "real-session" } : { user };
    } else if (url.endsWith("app-admin")) data = { isAdmin: false };
    else {
      const q=body.query;
      if(q.op==="insert") { saved.push({ ...q.values, id: "saved-row", created_at: "2026-11-24" }); data={data:[saved.at(-1)]}; }
      else data={data: q.table==="vibesave_downloads" ? saved.filter(r=>r.videoId) : saved.filter(r=>r.name)};
    }
    return new Response(JSON.stringify(data));
  } };
  const source = transform(buildVibeSaveCloudClient(), { transforms: ["typescript"] }).code.replace('import.meta.env.VITE_PELLUX_CLOUD_ORIGIN', 'undefined').replaceAll("export ", "");
  vm.runInNewContext(source+"\nthis.cloudFetch=cloudFetch",context);
  return { ...context, values, saved, requests };
}

describe("VibeSave real Cloud", () => {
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
  it("signs up through project-auth and stores only the session locally, never credentials or profile data", async () => {
    const c=client();
    const r=await c.cloudFetch("/api/auth/register",{body:JSON.stringify({email:"cloud@example.test",password:"not-stored",name:"Cloud User"})});
    expect(r.status).toBe(200);
    const data=await r.json();
    expect(data.user.id).toBe("cloud-account");
    expect(data.user.isAdmin).toBe(false);
    expect(c.requests[0].body.action).toBe("signup");
    expect([...c.values.values()]).toEqual(["real-session"]);
    expect(c.saved[0].user_id).toBe("cloud-account");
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
    expect(c.requests.filter(r=>r.url.endsWith("app-data")).every(r=>r.headers.Authorization==="Bearer real-session")).toBe(true);
  });
  it("rejects signed-out history and regular-user admin access", async () => {
    const c=client();
    expect((await c.cloudFetch("/api/downloads/history")).status).toBe(401);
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
});