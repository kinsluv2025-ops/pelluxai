import { runInNewContext } from "node:vm";
import { describe, it, expect } from "vitest";
import { MYNDELY_PREVIEW_CLIENT } from "./myndely-preview";

function load(storage = new Map()) {
  const source = MYNDELY_PREVIEW_CLIENT.replace(/^import .*;$/gm, "").replace(/export const /g, "const ");
  return runInNewContext(`const photo1="photo1",photo2="photo2",photo3="photo3";${source};supabase`, {
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    crypto: { randomUUID: () => Math.random().toString(), subtle: globalThis.crypto.subtle }, queueMicrotask, TextEncoder,
  });
}

describe("Myndely preview accounts", () => {
  it("creates an account that can sign in again after reload with the right password only", async () => {
    const storage = new Map(), client = load(storage);
    const up = await client.auth.signUp({ email: "New@Example.com", password: "secret12", options: { data: { country: "NG" } } });
    expect(up.error).toBeNull();
    expect(up.data.session).not.toBeNull();
    await client.auth.signOut();
    const again = load(storage);
    expect((await again.auth.signInWithPassword({ email: "new@example.com", password: "wrong123" })).error).not.toBeNull();
    const ok = await again.auth.signInWithPassword({ email: "new@example.com", password: "secret12" });
    expect(ok.error).toBeNull();
    expect(ok.data.user.id).toBe(up.data.user.id);
  });
  it("rejects a duplicate email and short passwords", async () => {
    const client = load();
    expect((await client.auth.signUp({ email: "a@b.co", password: "123" })).error).not.toBeNull();
    await client.auth.signUp({ email: "a@b.co", password: "secret12" });
    expect((await client.auth.signUp({ email: "a@b.co", password: "secret12" })).error).not.toBeNull();
  });
  it("never sends a real reset email or Google sign-in", async () => {
    const client = load();
    expect((await client.auth.resetPasswordForEmail("a@b.co")).error).not.toBeNull();
    expect((await client.auth.signInWithOAuth({ provider: "google" })).error).not.toBeNull();
  });
});

describe("Myndely isolated preview", () => {
  it("saves profile edits across preview reloads without a network client", async () => {
    const storage = new Map(), client = load(storage);
    const { data } = await client.auth.getUser();
    await client.from("profiles").upsert({ id: data.user.id, display_name: "Updated member" });
    const row = await load(storage).from("profiles").select("*").eq("id", data.user.id).single();
    expect(row.data.display_name).toBe("Updated member");
  });
  it("keeps messages locally and reads them back after reload", async () => {
    const storage = new Map(), client = load(storage);
    const { data } = await client.auth.getUser();
    const { data: threads } = await client.rpc("dm_threads");
    await client.from("direct_messages").insert({ sender_id: data.user.id, recipient_id: threads[0].partner_id, body: "Hello preview" });
    const { data: reloaded } = await load(storage).rpc("dm_threads");
    expect(reloaded[0].last_body).toBe("Hello preview");
    expect(reloaded[0].last_mine).toBe(true);
  });
  it("blocks real money, broadcasting and administrator actions", async () => {
    const client = load();
    expect((await client.rpc("has_role", { _role: "admin" })).data).toBe(false);
    expect((await client.rpc("request_withdrawal")).error).not.toBeNull();
    expect((await client.from("reports").insert({ details: "not a real report" })).error).not.toBeNull();
    expect((await client.functions.invoke("start-stream")).error).not.toBeNull();
  });
  it("maps sample live rooms to the member directory contract", async () => {
    const { data } = await load().rpc("user_live_rooms", { _uids: ["22222222-2222-4222-8222-222222222222"] });
    expect(data[0].owner_id).toBe("22222222-2222-4222-8222-222222222222");
    expect(data[0].room).toBe("u-luna-preview");
  });
});