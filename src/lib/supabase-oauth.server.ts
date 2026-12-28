import { resolveStoredKey } from "@/lib/ai/providers.server";
import { SUPABASE_REDIRECT_URI, supabaseGrant } from "@/lib/supabase-oauth";

const TOKEN_URL = "https://api.supabase.com/v1/oauth/token";
export const SUPABASE_API = "https://api.supabase.com/v1";

/** Server environment first (SUPABASE_OAUTH_*), then the keys saved in Admin. Values never leave the server. */
export async function supabaseOAuthConfig() {
  const envId = (process.env["SUPABASE_OAUTH_CLIENT_ID"] ?? "").trim();
  const envSecret = (process.env["SUPABASE_OAUTH_CLIENT_SECRET"] ?? "").trim();
  if (envId && envSecret) return { clientId: envId, clientSecret: envSecret };
  const clientId = (await resolveStoredKey("supabase_client_id")).trim();
  const clientSecret = (await resolveStoredKey("supabase_client_secret")).trim();
  return { clientId, clientSecret };
}

/** The exact return address registered on the OAuth app for the Connect Supabase link. */
export function supabaseRedirectUri() {
  const raw = (process.env["SUPABASE_OAUTH_REDIRECT_URI"] ?? "").trim();
  if (!raw) return SUPABASE_REDIRECT_URI;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" && u.pathname === "/api/supabase/callback" && !u.search && !u.hash) {
      // The retired .com callback now redirects to the primary .app host, where its host-scoped cookies are absent.
      if (u.origin === "https://pelluxai.com") return SUPABASE_REDIRECT_URI;
      return u.toString();
    }
  } catch { /* fall through */ }
  return SUPABASE_REDIRECT_URI;
}

/**
 * The return address for one attempt. On the local development server only, the flow returns to that server so it
 * can be exercised end to end; everywhere else it is the one registered address.
 */
export function supabaseReturnAddress(requestUrl: string) {
  if (process.env["NODE_ENV"] === "development") {
    const origin = new URL(requestUrl).origin;
    if (origin === "http://localhost:8080" || origin === "http://127.0.0.1:8080") return `${origin}/api/supabase/callback`;
  }
  return supabaseRedirectUri();
}

export type SupabaseTokens = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
  scope: string | null;
  projectRefs: string[] | null;
};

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
    ...supabaseGrant(json),
  };
}

/**
 * A new approval replaces the saved scope and project list, so an old restriction never lingers and a new one always
 * applies. A renewal keeps what was approved unless Supabase states it again.
 */
export async function saveSupabaseTokens(userId: string, t: SupabaseTokens, renewal = false) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("supabase_connections").upsert({
    user_id: userId,
    access_token: t.accessToken,
    refresh_token: t.refreshToken,
    expires_at: t.expiresAt,
    updated_at: new Date().toISOString(),
    ...(renewal && t.scope === null ? {} : { scope: t.scope }),
    ...(renewal && t.projectRefs === null ? {} : { project_refs: t.projectRefs }),
  });
  return !error;
}

/**
 * A usable access token for this account, renewed when close to expiry, with the projects the account approved
 * (null = no list was given). null means the account must connect again.
 */
export async function supabaseAccess(userId: string): Promise<{ token: string; projectRefs: string[] | null } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("supabase_connections")
    .select("access_token, refresh_token, expires_at, project_refs")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  if (new Date(data.expires_at).getTime() - Date.now() > 60_000) return { token: data.access_token, projectRefs: data.project_refs };
  if (!data.refresh_token) return null;
  const next = await supabaseTokenRequest({ grant_type: "refresh_token", refresh_token: data.refresh_token });
  if (!next) return null;
  // Supabase replaces the refresh token on use; keep the old one only if none came back.
  if (!(await saveSupabaseTokens(userId, { ...next, refreshToken: next.refreshToken ?? data.refresh_token }, true))) return null;
  return { token: next.accessToken, projectRefs: next.projectRefs ?? data.project_refs };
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
