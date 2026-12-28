/** Client-safe rules for the Supabase account connection. Holds no credentials. */
export const SUPABASE_CALLBACK_PATH = "/api/public/supabase/callback";

const REF = /^[a-z0-9]{16,32}$/;

export function isSupabaseRef(ref: string) {
  return REF.test(ref);
}

export function supabaseProjectUrl(ref: string) {
  if (!REF.test(ref)) throw new Error("That Supabase project could not be recognised.");
  return `https://${ref}.supabase.co`;
}

/** The one key a browser may hold: publishable first, the older anon key second. Secret keys are never returned. */
export function publicSupabaseKey(keys: unknown): string | null {
  if (!Array.isArray(keys)) return null;
  let anon: string | null = null;
  for (const k of keys as Record<string, unknown>[]) {
    if (!k || typeof k !== "object") continue;
    const value = k["api_key"];
    if (typeof value !== "string" || value.length < 20) continue;
    const name = typeof k["name"] === "string" ? k["name"] : "";
    const type = typeof k["type"] === "string" ? k["type"] : "";
    if (type === "secret" || /service_role/i.test(name) || value.startsWith("sb_secret_")) continue;
    if (type === "publishable" || value.startsWith("sb_publishable_")) return value;
    if (name === "anon" && !anon) anon = value;
  }
  return anon;
}

/** Projects as shown in the picker: reference, name and region only. */
export function supabaseProjectList(body: unknown): { ref: string; name: string; region: string }[] {
  if (!Array.isArray(body)) return [];
  const out: { ref: string; name: string; region: string }[] = [];
  for (const p of body as Record<string, unknown>[]) {
    if (!p || typeof p !== "object") continue;
    const ref = typeof p["id"] === "string" ? p["id"] : typeof p["ref"] === "string" ? p["ref"] : "";
    if (!REF.test(ref)) continue;
    out.push({
      ref,
      name: typeof p["name"] === "string" && p["name"].trim() ? p["name"].trim().slice(0, 80) : ref,
      region: typeof p["region"] === "string" ? p["region"].slice(0, 40) : "",
    });
  }
  return out;
}

/** Where Supabase sends the account back for the Connect Supabase link. */
export const SUPABASE_REDIRECT_URI = "https://pelluxai.app/api/supabase/callback";
export const SUPABASE_PICKER_PATH = "/build/supabase";

export function supabaseAuthorizeUrl(p: { clientId: string; redirectUri: string; state: string; challenge: string }) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
  });
  return `https://api.supabase.com/v1/oauth/authorize?${params}`;
}

/** What the account approved: the scope text and, when Supabase names them, the only projects it may reach. */
export function supabaseGrant(json: unknown): { scope: string | null; projectRefs: string[] | null } {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const scope = typeof o["scope"] === "string" && o["scope"].trim() ? o["scope"].trim().slice(0, 500) : null;
  const refs = o["project_refs"];
  if (!Array.isArray(refs)) return { scope, projectRefs: null };
  // An approved list stays a list even when nothing in it is usable: empty means no project, never every project.
  return { scope, projectRefs: [...new Set(refs.filter((r): r is string => typeof r === "string" && REF.test(r)))] };
}

/** A saved list limits the account to those projects; no list (null) leaves every project of the account available. */
export function supabaseRefAllowed(ref: string, projectRefs: readonly string[] | null | undefined) {
  if (!REF.test(ref)) return false;
  return Array.isArray(projectRefs) ? projectRefs.includes(ref) : true;
}

export function approvedSupabaseProjects<T extends { ref: string }>(projects: T[], projectRefs: readonly string[] | null | undefined) {
  return projects.filter((p) => supabaseRefAllowed(p.ref, projectRefs));
}

/** Reads one cookie from a Cookie header. */
export function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}
