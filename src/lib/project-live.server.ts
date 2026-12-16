// Live video passes for hosted apps that keep their own accounts on their own backend (e.g. Myndely Live).
// The visitor's sign-in is checked with the app's backend, and room rules are read with the visitor's own
// session, so the page never holds a Pellux key and cannot grant itself a broadcast pass.
import { z } from "zod";

export const liveBody = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("stage"), room: z.string().regex(/^[a-z0-9-]{3,64}$/), publish: z.boolean() }),
  z.object({ kind: z.literal("call"), partner: z.string().uuid() }),
  z.object({ kind: z.literal("seat"), room: z.string().regex(/^[a-z0-9-]{3,58}$/) }),
]);
export type LiveBody = z.infer<typeof liveBody>;

export type LiveBackend = { url: string; key: string };
export type LivePass = { room: string; identity: string; canPublish: boolean; guestIdentity?: string };
export type LiveDenied = { error: string; status: number };

/** Reads the app's own backend address and public key from its saved .env; only managed backend hosts are accepted. */
export function liveBackendFromEnv(env: string): LiveBackend | null {
  const vars = new Map<string, string>();
  for (const line of env.split(/\r?\n/)) {
    const at = line.indexOf("=");
    if (at < 1) continue;
    vars.set(line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^["']|["']$/g, ""));
  }
  const url = (vars.get("VITE_SUPABASE_URL") ?? vars.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
  const key = vars.get("VITE_SUPABASE_PUBLISHABLE_KEY") ?? vars.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  if (!/^https:\/\/[a-z0-9-]+\.(?:supabase\.co|lovable\.cloud)$/.test(url)) return null;
  if (!/^[A-Za-z0-9._-]{20,600}$/.test(key)) return null;
  return { url, key };
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const shortId = () => crypto.randomUUID().slice(0, 8);
const denied = (error: string, status: number): LiveDenied => ({ error, status });

/** Decides which room, name and rights a signed-in visitor gets. Never trusts anything the page claims about itself. */
export async function resolveLivePass(
  backend: LiveBackend,
  token: string,
  body: LiveBody,
  opts: { country?: string; fetch?: Fetch } = {},
): Promise<LivePass | LiveDenied> {
  const f = opts.fetch ?? ((u, i) => fetch(u, i));
  if (!token || token.split(".").length !== 3 || token.length > 4000) return denied("Sign in first", 401);
  const headers = { apikey: backend.key, authorization: `Bearer ${token}`, "content-type": "application/json", "user-agent": "Mozilla/5.0 (compatible; PelluxLive/1.0)" };
  const call = async (path: string, payload?: unknown): Promise<unknown> => {
    const res = await f(`${backend.url}${path}`, payload === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(payload) });
    if (!res.ok) return null;
    return res.json().catch(() => null);
  };
  const first = (v: unknown) => ((Array.isArray(v) ? v[0] : v) ?? null) as Record<string, unknown> | null;

  const user = first(await call("/auth/v1/user"));
  const uid = typeof user?.["id"] === "string" ? user["id"] : "";
  if (!/^[0-9a-f-]{36}$/.test(uid)) return denied("Sign in first", 401);

  if (body.kind === "call") {
    if (body.partner === uid) return denied("You can't call yourself", 400);
    const ids = [uid, body.partner].sort().map((x) => x.replace(/-/g, "").slice(0, 12));
    return { room: `call-${ids[0]}-${ids[1]}`, identity: `c-${shortId()}`, canPublish: true };
  }

  const allowed = async (room: string) => {
    const country = /^[A-Z]{2}$/.test(opts.country ?? "") ? opts.country : "";
    return first(await call("/rest/v1/rpc/room_access", { _room: room, _country: country }))?.["status"] === "ok";
  };

  if (body.kind === "stage") {
    if (body.publish) {
      const host = first(await call("/rest/v1/rpc/room_host", { _room: body.room }));
      if (!host || host["owner_id"] !== uid) return denied("You can only broadcast in your own room", 403);
      return { room: body.room, identity: `host-${shortId()}`, canPublish: true };
    }
    if (!(await allowed(body.room))) return denied("You don't have access to this live", 403);
    return { room: body.room, identity: `viewer-${shortId()}`, canPublish: false };
  }

  if (!(await allowed(body.room))) return denied("You don't have access to this live", 403);
  const seat = first(await call(`/rest/v1/live_seats?room_id=eq.${encodeURIComponent(body.room)}&select=guest_id,nonce&limit=1`));
  const nonce = typeof seat?.["nonce"] === "string" && /^[A-Za-z0-9]{4,64}$/.test(seat["nonce"]) ? seat["nonce"] : "";
  if (!seat || !nonce) return denied("No guest on stage", 404);
  const guestIdentity = `guest-${nonce}`;
  const canPublish = seat["guest_id"] === uid;
  return { room: `seat-${body.room}`, identity: canPublish ? guestIdentity : `sv-${shortId()}`, canPublish, guestIdentity };
}
