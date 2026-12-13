import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Keys the signed-in developer owns. The secret itself is never returned. */
export const listApiKeys = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("user_api_keys")
      .select("id, name, key_prefix, last_four, last_used_at, revoked_at, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/** Creates a key and returns the plaintext once — it cannot be read again. */
export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { name?: string }) =>
    z.object({ name: z.string().trim().min(1).max(60).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { API_KEY_PREFIX, generateApiKey, hashApiKey } = await import("@/lib/api-keys.server");

    const { count } = await context.supabase
      .from("user_api_keys")
      .select("id", { count: "exact", head: true })
      .is("revoked_at", null);
    if ((count ?? 0) >= 5) {
      throw new Error("You already have 5 active keys. Revoke one before creating another.");
    }

    const key = generateApiKey();
    const { data: row, error } = await context.supabase
      .from("user_api_keys")
      .insert({
        user_id: context.userId,
        name: data.name ?? "Developer key",
        key_prefix: API_KEY_PREFIX,
        key_hash: await hashApiKey(key),
        last_four: key.slice(-4),
      })
      .select("id, name, key_prefix, last_four, created_at")
      .single();
    if (error) throw new Error(error.message);
    return { ...row!, key };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("user_api_keys")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    // End live calls started with passes issued before the revoke, so a revoked key can't keep a call open.
    try {
      const { closeUserLiveKitRooms, MAX_ROOM_TTL } = await import("./livekit.server");
      await closeUserLiveKitRooms(context.userId);
      // Passes issued just before the revoke stay valid briefly; keep closing every second until they have all expired,
      // so a late join is disconnected almost immediately instead of lasting the whole window.
      const until = Date.now() + (MAX_ROOM_TTL + 1) * 1000;
      while (Date.now() < until) {
        await new Promise((r) => setTimeout(r, 1000));
        await closeUserLiveKitRooms(context.userId).catch(() => undefined);
      }
    } catch { /* live rooms not configured */ }
    return { ok: true };
  });
