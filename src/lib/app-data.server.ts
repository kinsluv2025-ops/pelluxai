// Generic row store for apps hosted on Pellux (no own database). Rows live in project_app_rows,
// scoped per project; visibility and write rights are decided here, never by the browser.
export type Filter = { op: string; col: string; val: unknown };
export type AppQuery = {
  op: "select" | "insert" | "upsert" | "update" | "delete";
  table: string;
  filters?: Filter[];
  or?: string | null;
  order?: { col: string; asc: boolean }[];
  limit?: number | null;
  offset?: number | null;
  values?: unknown;
  onConflict?: string | null;
  count?: boolean;
};
export type Actor = { accountId: string | null; isAdmin: boolean };

export const TABLE_RE = /^[a-z_][a-z0-9_]{0,62}$/;
const ALIASES: Record<string, string> = { user_pages_safe: "user_pages", public_developer_apps: "developer_oauth_clients" };
/** Readable by anyone (signed in or not). Everything else: only the owner, people named in the row, or the admin. */
export const PUBLIC_READ = new Set([
  "profiles", "posts", "post_likes", "post_comments", "post_views", "page_posts", "page_post_likes", "page_post_comments",
  "page_post_views", "user_pages", "page_followers", "page_likes", "page_comments", "user_follows", "stories", "story_reactions",
  "reels", "reel_likes", "reel_comments", "reel_views", "audio_rooms", "audio_room_listeners", "audio_room_speakers",
  "live_streams", "live_stream_guests", "live_stream_likes", "live_stream_comments", "live_stream_messages", "page_live_streams",
  "music_tracks", "audio", "videos", "app_settings", "app_releases", "creator_profiles", "marketplace_listings",
  "highlight_pins", "milestones", "developer_profiles",
]);
/** Only the admin may change these. */
export const ADMIN_WRITE = new Set(["app_settings", "app_releases", "user_roles", "product_eligibility_rules", "milestones", "payouts_admin"]);
const MAX_ROWS = 5000;

export const realTable = (t: string) => ALIASES[t] ?? t;

type Stored = { id: string; owner: string | null; data: Record<string, any> };

export function canRead(table: string, r: Stored, a: Actor) {
  if (a.isAdmin || PUBLIC_READ.has(table)) return true;
  if (!a.accountId) return false;
  if (r.owner === a.accountId) return true;
  return Object.values(r.data).some((v) => v === a.accountId);
}
export function canWrite(table: string, r: Stored | null, a: Actor) {
  if (!a.accountId) return false;
  if (a.isAdmin) return true;
  if (ADMIN_WRITE.has(table)) return false;
  return !r || r.owner === a.accountId;
}

const cmp = (x: any, y: any) => (x === y ? 0 : x == null ? -1 : y == null ? 1 : x < y ? -1 : 1);
/** Linear-time SQL LIKE matcher (% = any run, _ = one char); no regex, so patterns can't stall the server. */
function likeMatch(pattern: string, text: string, i: boolean): boolean {
  if (pattern.length > 500 || text.length > 100_000) return false;
  const p = i ? pattern.toLowerCase() : pattern;
  const t = i ? text.toLowerCase() : text;
  let pi = 0, ti = 0, star = -1, mark = 0;
  while (ti < t.length) {
    if (pi < p.length && (p[pi] === "_" || p[pi] === t[ti])) { pi++; ti++; }
    else if (pi < p.length && p[pi] === "%") { star = pi++; mark = ti; }
    else if (star !== -1) { pi = star + 1; ti = ++mark; }
    else return false;
  }
  while (pi < p.length && p[pi] === "%") pi++;
  return pi === p.length;
}
function parseVal(v: string): unknown {
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}
export function test(row: Record<string, any>, f: Filter): boolean {
  const v = row[f.col];
  const w: any = f.val;
  const loose = (a: any, b: any) => a === b || (a != null && b != null && String(a) === String(b));
  switch (f.op) {
    case "eq": return loose(v, w);
    case "neq": return !loose(v, w);
    case "gt": return v != null && cmp(v, w) > 0;
    case "gte": return v != null && cmp(v, w) >= 0;
    case "lt": return v != null && cmp(v, w) < 0;
    case "lte": return v != null && cmp(v, w) <= 0;
    case "in": return Array.isArray(w) && w.some((x) => loose(v, x));
    case "is": return w === null ? v == null : v === w;
    case "not.is": return w === null ? v != null : v !== w;
    case "not.eq": return !loose(v, w);
    case "not.in": return !(Array.isArray(w) && w.some((x) => loose(v, x)));
    case "like": return typeof v === "string" && likeMatch(String(w), v, false);
    case "ilike": return typeof v === "string" && likeMatch(String(w), v, true);
    case "contains": return Array.isArray(v) && Array.isArray(w) && w.every((x) => v.includes(x));
    default: return true;
  }
}
/** Parses PostgREST "a.eq.1,b.ilike.%x%" or-strings into filters (one level, no nesting). */
export function parseOr(s: string): Filter[] {
  return s.split(/,(?![^()]*\))/).map((part) => {
    const [col, ...rest] = part.split(".");
    let op = rest.shift() ?? "eq";
    if (op === "not") op = "not." + (rest.shift() ?? "eq");
    let raw = rest.join(".");
    const val = /^\(.*\)$/.test(raw) ? raw.slice(1, -1).split(",").map(parseVal) : parseVal(raw);
    return { col: col!, op, val };
  });
}
export function matches(row: Record<string, any>, q: Pick<AppQuery, "filters" | "or">) {
  if (!(q.filters ?? []).every((f) => test(row, f))) return false;
  if (q.or) return parseOr(q.or).some((f) => test(row, f));
  return true;
}

const RESERVED_FIELDS = new Set(["__proto__", "constructor", "prototype", "created_at", "updated_at"]);
const FIELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,62}$/;
/** Keeps only plain, well-named fields with bounded size; server owns timestamps. */
function cleanValues(v: Record<string, any>): Record<string, any> | null {
  const out: Record<string, any> = {};
  const keys = Object.keys(v);
  if (keys.length > 100) return null;
  for (const k of keys) {
    if (!FIELD_RE.test(k) || RESERVED_FIELDS.has(k)) continue;
    out[k] = v[k];
  }
  if (JSON.stringify(out).length > 100_000) return null;
  return out;
}

// Who-made-this fields always belong to the signed-in account, and privilege/status fields are admin-only,
// so app users can't impersonate others or grant themselves rights through free-form row data.
const IDENTITY_FIELDS = new Set(["user_id", "owner", "owner_id", "author_id", "account_id", "created_by", "creator_id", "sender_id"]);
const PRIVILEGED_FIELDS = new Set([
  "role", "roles", "is_admin", "admin", "is_verified", "verified", "is_moderator", "balance", "credits",
  "wallet_balance", "permissions", "status_admin", "is_banned", "banned",
]);
export function restrictValues(v: Record<string, any>, a: Actor, isInsert: boolean): Record<string, any> {
  if (a.isAdmin) return v;
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) {
    if (PRIVILEGED_FIELDS.has(k) || IDENTITY_FIELDS.has(k)) continue;
    out[k] = val;
  }
  if (isInsert) for (const k of Object.keys(v)) if (IDENTITY_FIELDS.has(k)) out[k] = a.accountId;
  return out;
}

// Non-admin writes keep only fields named somewhere in the project's own saved source code: the owner's
// code is the approved field list, so visitors can't attach extra fields the app never defined.
const FIELD_CACHE = new Map<string, { at: number; fields: Set<string> }>();
export function fieldsFromSource(contents: string[]): Set<string> {
  const out = new Set<string>();
  for (const c of contents) for (const m of String(c ?? "").matchAll(/[A-Za-z][A-Za-z0-9_]{0,62}/g)) out.add(m[0]);
  return out;
}
async function approvedFields(db: any, projectId: string): Promise<Set<string> | null> {
  const hit = FIELD_CACHE.get(projectId);
  if (hit && Date.now() - hit.at < 60_000) return hit.fields;
  const { data, error } = await db.from("project_files").select("content").eq("project_id", projectId).limit(2000);
  if (error) return null;
  const fields = fieldsFromSource((data ?? []).map((f: any) => f.content));
  FIELD_CACHE.set(projectId, { at: Date.now(), fields });
  return fields;
}
export function allowOnly(v: Record<string, any>, fields: Set<string>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, val] of Object.entries(v)) if (k === "id" || fields.has(k)) out[k] = val;
  return out;
}

const view = (r: Stored): Record<string, any> => ({ ...r.data, id: r.data["id"] ?? r.id });

export async function runAppQuery(db: any, projectId: string, a: Actor, q: AppQuery) {
  // Tables starting with "_" are reserved for Pellux (e.g. the email log) and never reachable from apps.
  if (!TABLE_RE.test(q.table) || q.table.startsWith("_")) return { error: "invalid_table", status: 400 };
  const table = realTable(q.table);
  const { data: raw, error } = await db.from("project_app_rows").select("id, owner, data").eq("project_id", projectId).eq("tbl", table).order("created_at", { ascending: false }).limit(MAX_ROWS);
  if (error) return { error: "internal_error", status: 500 };
  const rows: Stored[] = raw ?? [];
  const now = new Date().toISOString();

  if (q.op === "select") {
    let out = rows.filter((r) => canRead(table, r, a)).map(view).filter((r) => matches(r, q));
    for (const o of [...(q.order ?? [])].reverse()) out.sort((x, y) => (o.asc ? 1 : -1) * cmp(x[o.col], y[o.col]));
    const total = out.length;
    const off = Math.max(0, q.offset ?? 0);
    out = out.slice(off, q.limit != null ? off + Math.max(0, q.limit) : undefined);
    return { data: out, count: q.count ? total : null };
  }

  if (!a.accountId) return { error: "Sign in first.", status: 401 };
  const list = (Array.isArray(q.values) ? q.values : [q.values]).filter((v) => v && typeof v === "object" && !Array.isArray(v)).map((v) => cleanValues(v as Record<string, any>));
  if (list.some((v) => v === null)) return { error: "Too many or too large fields.", status: 400 };
  // Admins also write only fields the app's own code defines, so saved records keep the expected shape.
  if (q.op !== "delete") {
    const fields = await approvedFields(db, projectId);
    if (!fields) return { error: "internal_error", status: 500 };
    for (let i = 0; i < list.length; i++) list[i] = allowOnly(list[i] as Record<string, any>, fields);
  }

  if (q.op === "insert" || q.op === "upsert") {
    if (!canWrite(table, null, a)) return { error: "forbidden", status: 403 };
    const keys = (q.onConflict || "id").split(",").map((s) => s.trim());
    const result: any[] = [];
    for (const v of (list as Record<string, any>[]).slice(0, 500)) {
      const existing = q.op === "upsert" && keys.every((k) => v[k] != null) ? rows.find((r) => keys.every((k) => String(view(r)[k]) === String(v[k]))) : undefined;
      if (existing) {
        if (!canWrite(table, existing, a)) return { error: "forbidden", status: 403 };
        const data = { ...existing.data, ...restrictValues(v, a, false), id: existing.data["id"] ?? v["id"], updated_at: now };
        const { error: e } = await db.from("project_app_rows").update({ data, updated_at: now }).eq("id", existing.id);
        if (e) return { error: "internal_error", status: 500 };
        result.push(view({ ...existing, data }));
        continue;
      }
      const id = typeof v["id"] === "string" && v["id"] ? v["id"] : crypto.randomUUID();
      if (rows.some((r) => String(view(r)["id"]) === id)) return { error: "duplicate key", status: 409 };
      const data = { created_at: now, updated_at: now, ...restrictValues(v, a, true), id };
      const { error: e } = await db.from("project_app_rows").insert({ project_id: projectId, tbl: table, owner: a.accountId, data });
      if (e) return { error: "internal_error", status: 500 };
      result.push(data);
    }
    return { data: result };
  }

  const targets = rows.filter((r) => canRead(table, r, a) && matches(view(r), q));
  if (targets.some((r) => !canWrite(table, r, a))) return { error: "forbidden", status: 403 };
  if (q.op === "delete") {
    if (targets.length) {
      const { error: e } = await db.from("project_app_rows").delete().in("id", targets.map((r) => r.id));
      if (e) return { error: "internal_error", status: 500 };
    }
    return { data: targets.map(view) };
  }
  const patch = restrictValues({ ...((list[0] ?? {}) as Record<string, any>) }, a, false);
  delete patch["id"];
  const result: any[] = [];
  for (const r of targets) {
    const data = { ...r.data, ...patch, updated_at: now };
    const { error: e } = await db.from("project_app_rows").update({ data, updated_at: now }).eq("id", r.id);
    if (e) return { error: "internal_error", status: 500 };
    result.push(view({ ...r, data }));
  }
  return { data: result };
}

/** Creates the signed-in account's profile row the first time it is seen. */
export async function ensureProfile(db: any, projectId: string, acct: { id: string; email?: string | null; display_name?: string | null }) {
  const { data } = await db.from("project_app_rows").select("id").eq("project_id", projectId).eq("tbl", "profiles").eq("owner", acct.id).limit(1);
  if (data?.length) return;
  const now = new Date().toISOString();
  const name = acct.display_name || (acct.email ? acct.email.split("@")[0] : "Member");
  const username = String(name).toLowerCase().replace(/[^a-z0-9_]/g, "") + acct.id.slice(0, 4);
  await db.from("project_app_rows").insert({ project_id: projectId, tbl: "profiles", owner: acct.id, data: { id: acct.id, user_id: acct.id, full_name: name, display_name: name, username, avatar_url: null, created_at: now, updated_at: now } });
}
