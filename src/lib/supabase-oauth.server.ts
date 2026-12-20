import { resolveStoredKey } from "@/lib/ai/providers.server";

const TOKEN_URL = "https://api.supabase.com/v1/oauth/token";
export const SUPABASE_API = "https://api.supabase.com/v1";

export async function supabaseOAuthConfig() {
  const clientId = (await resolveStoredKey("supabase_client_id")).trim();
  const clientSecret = (await resolveStoredKey("supabase_client_secret")).trim();
  return { clientId, clientSecret };
}

export type SupabaseTokens = { accessToken: string; refreshToken: string | null; expiresAt: string };

/** Exchanges a code or refresh token. Returns null on any refusal; upstream text is never surfaced or logged. */
export async function supabaseTokenRequest(body: Record<string, string>): Promise<SupabaseTokens | null> {
  const { clientId, clientSecret } = await supabaseOAuthConfig();
  if (!clientId || !clientSecret) return null;
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      },
      body: new URLSearchParams(body).toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return null;
  }
  const json = (await res.json().catch(() => ({}))) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  if (!res.ok || typeof json.access_token !== "string" || !json.access_token) return null;
  const seconds = typeof json.expires_in === "number" && json.expires_in > 0 ? json.expires_in : 3600;
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === "string" && json.refresh_token ? json.refresh_token : null,
    expiresAt: new Date(Date.now() + seconds * 1000).toISOString(),
  };
}

export async function saveSupabaseTokens(userId: string, t: SupabaseTokens) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("supabase_connections").upsert({
    user_id: userId,
    access_token: t.accessToken,
    refresh_token: t.refreshToken,
    expires_at: t.expiresAt,
    updated_at: new Date().toISOString(),
  });
  return !error;
}

/** A usable access token for this account, renewed when close to expiry; null means the account must connect again. */
export async function supabaseAccessToken(userId: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("supabase_connections")
    .select("access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  if (new Date(data.expires_at).getTime() - Date.now() > 60_000) return data.access_token;
  if (!data.refresh_token) return null;
  const next = await supabaseTokenRequest({ grant_type: "refresh_token", refresh_token: data.refresh_token });
  if (!next) return null;
  // Supabase replaces the refresh token on use; keep the old one only if none came back.
  if (!(await saveSupabaseTokens(userId, { ...next, refreshToken: next.refreshToken ?? data.refresh_token }))) return null;
  return next.accessToken;
}

export async function supabaseApi(token: string, path: string) {
  try {
    const res = await fetch(`${SUPABASE_API}${path}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: res.ok, status: res.status, body: (await res.json().catch(() => null)) as unknown };
  } catch {
    return { ok: false, status: 0, body: null as unknown };
  }
}
