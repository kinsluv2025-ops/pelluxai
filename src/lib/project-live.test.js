import { describe, it, expect } from "vitest";
import { liveBackendFromEnv, resolveLivePass, liveBody } from "./project-live.server";

const backend = { url: "https://abc.lovable.cloud", key: "k".repeat(30) };
const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TOKEN = "a.b.c";
/** Fake app backend: the signed-in member, who owns the room, whether they may watch, and who sits on stage. */
const fake = ({ user = ME, owner = ME, access = "ok", seat = null } = {}) => async (url) => {
  const reply = (v, ok = true) => ({ ok, json: async () => v });
  if (url.endsWith("/auth/v1/user")) return user ? reply({ id: user }) : reply({}, false);
  if (url.endsWith("/rpc/room_host")) return reply(owner ? [{ owner_id: owner }] : []);
  if (url.endsWith("/rpc/room_access")) return reply([{ status: access }]);
  if (url.includes("/live_seats")) return reply(seat ? [seat] : []);
  return reply(null, false);
};
const pass = (body, world) => resolveLivePass(backend, TOKEN, liveBody.parse(body), { fetch: fake(world) });

describe("live video passes for an app's own members", () => {
  it("lets the room owner broadcast", async () => {
    const p = await pass({ kind: "stage", room: "u-my-room", publish: true });
    expect(p).toMatchObject({ room: "u-my-room", canPublish: true });
    expect(p.identity).toMatch(/^host-/);
  });
  it("refuses a broadcast pass for someone else's room or a room that does not exist", async () => {
    expect(await pass({ kind: "stage", room: "u-my-room", publish: true }, { owner: OTHER })).toMatchObject({ status: 403 });
    expect(await pass({ kind: "stage", room: "u-my-room", publish: true }, { owner: "" })).toMatchObject({ status: 403 });
  });
  it("gives viewers a watch-only pass, and none when the room is closed to them", async () => {
    const p = await pass({ kind: "stage", room: "u-my-room", publish: false }, { owner: OTHER });
    expect(p).toMatchObject({ canPublish: false });
    expect(p.identity).toMatch(/^viewer-/);
    expect(await pass({ kind: "stage", room: "u-my-room", publish: false }, { access: "pay" })).toMatchObject({ status: 403 });
  });
  it("refuses anyone who is not signed in", async () => {
    expect(await pass({ kind: "stage", room: "u-my-room", publish: false }, { user: "" })).toMatchObject({ status: 401 });
    expect(await resolveLivePass(backend, "", liveBody.parse({ kind: "call", partner: OTHER }), { fetch: fake() })).toMatchObject({ status: 401 });
  });
  it("puts both people of a private call in the same room whoever starts it", async () => {
    const a = await pass({ kind: "call", partner: OTHER });
    const b = await pass({ kind: "call", partner: ME }, { user: OTHER });
    expect(a.room).toBe(b.room);
    expect(await pass({ kind: "call", partner: ME })).toMatchObject({ status: 400 });
  });
  it("lets only the seated guest speak on stage", async () => {
    const seat = { guest_id: ME, nonce: "abcd1234" };
    expect(await pass({ kind: "seat", room: "u-my-room" }, { seat })).toMatchObject({ room: "seat-u-my-room", canPublish: true, identity: "guest-abcd1234" });
    expect(await pass({ kind: "seat", room: "u-my-room" }, { user: OTHER, seat })).toMatchObject({ canPublish: false, guestIdentity: "guest-abcd1234" });
    expect(await pass({ kind: "seat", room: "u-my-room" })).toMatchObject({ status: 404 });
  });
});

describe("app backend address", () => {
  it("accepts only managed backend hosts over https", () => {
    const env = (url) => `VITE_SUPABASE_URL="${url}"\nVITE_SUPABASE_PUBLISHABLE_KEY="${"k".repeat(30)}"`;
    expect(liveBackendFromEnv(env("https://abc.lovable.cloud/"))?.url).toBe("https://abc.lovable.cloud");
    expect(liveBackendFromEnv(env("https://abc.supabase.co"))).not.toBeNull();
    expect(liveBackendFromEnv(env("http://abc.supabase.co"))).toBeNull();
    expect(liveBackendFromEnv(env("https://169.254.169.254"))).toBeNull();
    expect(liveBackendFromEnv(env("https://abc.supabase.co.evil.example"))).toBeNull();
    expect(liveBackendFromEnv("")).toBeNull();
  });
});
