// LiveKit room tokens, signed on the server (HS256 JWT via Web Crypto so it
// runs on the edge runtime). Credentials come from Admin → Providers first,
// environment variables second, and never leave the server.
import { resolveStoredKey } from "@/lib/ai/providers.server";

export const DEV_PLANS = {
  month: { id: "livekit_month", name: "Pellux Live Developer", amountCents: 1800, price: "$18", interval: "month" },
  year: { id: "livekit_year", name: "Pellux Live Developer (yearly)", amountCents: 18000, price: "$180", interval: "year" },
} as const;
export const DEV_PLAN = DEV_PLANS.month;
export const TRIAL_DAYS = 3;

export class LiveKitNotConfiguredError extends Error {
  status = 503;
  constructor() {
    super("Live voice and video is not set up yet. Add the live server details in Admin → Providers.");
  }
}

export async function liveKitConfig() {
  const [url, key, secret] = await Promise.all([
    resolveStoredKey("livekit_url"),
    resolveStoredKey("livekit_key"),
    resolveStoredKey("livekit_secret"),
  ]);
  if (!url || !key || !secret) throw new LiveKitNotConfiguredError();
  return { url, key, secret };
}

function b64url(input: Uint8Array | string) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signLiveKitToken(opts: {
  apiKey: string;
  apiSecret: string;
  identity: string;
  name?: string | undefined;
  room: string;
  ttlSeconds?: number | undefined;
  canPublish?: boolean;
  admin?: boolean;
}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: opts.apiKey,
    sub: opts.identity,
    name: opts.name ?? opts.identity,
    nbf: now,
    exp: now + (opts.ttlSeconds ?? 3600),
    video: opts.admin ? { roomList: true, roomAdmin: true, room: opts.room } : {
      room: opts.room,
      roomJoin: true,
      canPublish: opts.canPublish ?? true,
      canSubscribe: true,
      canPublishData: true,
    },
  };
  const data = `${b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64url(JSON.stringify(payload))}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(opts.apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data)));
  return `${data}.${b64url(sig)}`;
}

/** True when the user is a workspace admin (SUPER_ADMIN or ADMIN) — free live access. */
export async function isWorkspaceAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role, created_by")
    .eq("user_id", userId)
    .in("role", ["SUPER_ADMIN", "ADMIN"] as never);
  const { activeRoleRows } = await import("@/lib/role-issuer.server");
  return (await activeRoleRows(supabaseAdmin, userId, data ?? [])).length > 0;
}

/** True when the user is an admin or has a paid, unexpired developer subscription. */
export async function hasActiveDevSubscription(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // A suspended account gets no live access on any path, including apps it owns.
  const { data: profile } = await supabaseAdmin.from("profiles").select("suspended").eq("id", userId).maybeSingle();
  if (profile?.suspended) return false;
  if (await isWorkspaceAdmin(userId)) return true;
  const { data } = await supabaseAdmin
    .from("developer_subscriptions")
    .select("status, current_period_end")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data || data.status !== "active") return false;
  return !data.current_period_end || new Date(data.current_period_end).getTime() > Date.now();
}

export async function issueRoomToken(userId: string, room: string, name?: string, ttlSeconds?: number, canPublish = true) {
  const cfg = await liveKitConfig();
  const token = await signLiveKitToken({
    apiKey: cfg.key,
    apiSecret: cfg.secret,
    identity: name ? `${name}-${userId.slice(0, 8)}` : userId,
    name,
    room: `u${userId.slice(0, 8)}-${room}`,
    // Short passes limit how long a cancelled plan can keep joining.
    ttlSeconds: Math.min(ttlSeconds ?? MAX_ROOM_TTL, MAX_ROOM_TTL),
    canPublish,
  });
  return { token, url: cfg.url, room: `u${userId.slice(0, 8)}-${room}` };
}

export const MAX_ROOM_TTL = 10;

/** Closes every live room of a user (called when their plan is cancelled), disconnecting everyone in them. */
export async function closeUserLiveKitRooms(userId: string) {
  const cfg = await liveKitConfig();
  const base = cfg.url.replace(/^ws(s?):\/\//, "http$1://").replace(/\/+$/, "");
  const prefix = `u${userId.slice(0, 8)}-`;
  const call = async (method: string, body: unknown, room = "") => {
    const token = await signLiveKitToken({ apiKey: cfg.key, apiSecret: cfg.secret, identity: "pellux-server", room, ttlSeconds: 60, admin: true });
    const res = await fetch(`${base}/twirp/livekit.RoomService/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`LiveKit ${method} failed (${res.status})`);
    return res.json() as Promise<{ rooms?: Array<{ name?: string }> }>;
  };
  const { rooms } = await call("ListRooms", {});
  for (const r of rooms ?? []) {
    if (r.name?.startsWith(prefix)) await call("DeleteRoom", { room: r.name }, r.name);
  }
}

/**
 * Closes a user's live rooms now and keeps closing them every second until every pass issued before
 * the call has expired. Passes cannot be recalled once issued, so this is what ends access after a
 * plan, key or role is taken away: a late join with an old pass is disconnected within a second.
 */
export async function closeUserLiveKitRoomsUntilPassesExpire(
  userId: string,
  opts: { close?: (userId: string) => Promise<void>; wait?: (ms: number) => Promise<void>; now?: () => number } = {},
) {
  const close = opts.close ?? closeUserLiveKitRooms;
  const wait = opts.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  await close(userId);
  const until = now() + (MAX_ROOM_TTL + 1) * 1000;
  while (now() < until) {
    await wait(1000);
    await close(userId).catch(() => undefined);
  }
}
