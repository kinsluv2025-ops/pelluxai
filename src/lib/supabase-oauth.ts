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
