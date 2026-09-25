/**
 * Developer API keys: hashed at rest, only the prefix and last four
 * characters are ever readable again.
 */

export const API_KEY_PREFIX = "clk_live_";

export async function hashApiKey(key: string): Promise<string> {
  const bytes = new TextEncoder().encode(key);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateApiKey(): string {
  const raw = crypto.getRandomValues(new Uint8Array(24));
  const body = Array.from(raw)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${API_KEY_PREFIX}${body}`;
}

/** Resolves a presented API key to the owning user, or null. */
export async function userIdForApiKey(presented: string): Promise<string | null> {
  const key = presented.trim();
  if (!key.startsWith(API_KEY_PREFIX)) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const hash = await hashApiKey(key);
  const { data } = await supabaseAdmin
    .from("user_api_keys")
    .select("id, user_id, revoked_at")
    .eq("key_hash", hash)
    .maybeSingle();
  if (!data || data.revoked_at) return null;
  void supabaseAdmin
    .from("user_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("suspended")
    .eq("id", data.user_id)
    .maybeSingle();
  if (profile?.suspended) return null;
  return data.user_id;
}
