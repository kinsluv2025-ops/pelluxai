/**
 * Project columns only the server may set. The database refuses browser writes to them
 * (column privileges + the projects_runtime_fields trigger); this is the matching request check.
 */
export const PROTECTED_PROJECT_FIELDS = [
  "supabase_url", "supabase_anon_key", "sandbox_id", "preview_url", "published_url",
  "user_id", "email_domain", "email_domain_verified",
] as const;

const camel = (name: string) => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
const BLOCKED = new Set<string>(PROTECTED_PROJECT_FIELDS.flatMap((f) => [f, camel(f)]));

/** Rejects a request that tries to carry a server-owned project field, instead of quietly dropping it. */
export function rejectProtectedProjectFields<T>(input: T): T {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const hit = Object.keys(input).find((key) => BLOCKED.has(key));
    if (hit) throw new Error(`"${hit}" is set by Pellux AI and cannot be changed from the browser.`);
  }
  return input;
}
