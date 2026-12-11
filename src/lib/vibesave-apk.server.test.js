import { describe, it, expect, vi, beforeEach } from "vitest";
import JSZip from "jszip";
import { APK_PROJECT } from "./vibesave-apk";
const state = vi.hoisted(() => ({ user: null, admin: false, saved: null, bytes: null }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({
  select: () => ({ match: () => ({ maybeSingle: async () => ({ data: state.saved ? { value: JSON.stringify(state.saved) } : null }) }) }),
  upsert: async (row) => { state.saved = JSON.parse(row.value); return {}; },
  delete: () => ({ match: async () => { state.saved = null; return {}; } }),
}) } }));
vi.mock("./project-auth.server", () => ({ getSessionUser: async () => state.user }));
vi.mock("./app-admin.server", () => ({ checkAppAdmin: async () => state.admin }));
vi.mock("./project-storage.server", () => ({
  putObject: async (_project, _key, bytes) => { state.bytes = bytes; },
  getObject: async () => state.bytes ? new Response(state.bytes) : null,
  deleteObject: async () => {},
}));
import { handleApk } from "./vibesave-apk.server";
const url = `https://pelluxai.com/api/public/project-apk/${APK_PROJECT}`;
async function upload(entries = ["AndroidManifest.xml", "classes.dex"]) {
  const zip = new JSZip(); entries.forEach(name => zip.file(name, "test fixture, not an installable app"));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const form = new FormData(); form.append("file", new File([bytes], "VibeSave.apk"));
  return handleApk(new Request(url, { method: "POST", headers: { Authorization: "Bearer test-session" }, body: form }), APK_PROJECT);
}
describe("APK owner authorization and public delivery", () => {
  beforeEach(() => { state.user = null; state.admin = false; state.saved = null; state.bytes = null; });
  it("rejects unauthenticated uploads", async () => expect((await upload()).status).toBe(401));
  it("rejects signed-in non-admins", async () => { state.user = { id: "member" }; expect((await upload()).status).toBe(403); });
  it("does not expose other projects", async () => expect((await handleApk(new Request(url), "another-project")).status).toBe(404));
  it("hides download until an APK is uploaded", async () => {
    expect(await (await handleApk(new Request(url + "?info"), APK_PROJECT)).json()).toMatchObject({ available: false });
    expect((await handleApk(new Request(url), APK_PROJECT)).status).toBe(404);
  });
  it("rejects a renamed ordinary ZIP", async () => { state.user = { id: "owner" }; state.admin = true; expect((await upload(["index.html"])).status).toBe(400); expect(state.saved).toBeNull(); });
  it("lets the owner upload and visitors download identical bytes", async () => {
    state.user = { id: "owner" }; state.admin = true; expect((await upload()).status).toBe(200);
    state.user = null; state.admin = false;
    const download = await handleApk(new Request(url), APK_PROJECT);
    expect(download.headers.get("Content-Disposition")).toBe('attachment; filename="VibeSave.apk"');
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(new Uint8Array(state.bytes));
  });
  it("owner removal revokes the public download", async () => {
    state.user = { id: "owner" }; state.admin = true; await upload();
    expect((await handleApk(new Request(url, { method: "DELETE", headers: { Authorization: "Bearer test-session" } }), APK_PROJECT)).status).toBe(200);
    expect((await handleApk(new Request(url), APK_PROJECT)).status).toBe(404);
  });
});