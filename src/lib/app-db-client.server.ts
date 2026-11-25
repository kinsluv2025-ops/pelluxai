// Visitor access to an app's own isolated database. Tables are reachable only
// when the owner set an access rule; queries are built here from validated
// identifiers and bound parameters, never from visitor-supplied SQL.
export type Rule = "public" | "members" | "owner" | "admin";
export type Who = { accountId: string | null; isAdmin: boolean };
export type AppDbQuery = {
  op: "select" | "insert" | "update" | "delete";
  table: string;
  where?: Record<string, unknown>;
  values?: Record<string, unknown>;
  order?: string;
  ascending?: boolean;
  limit?: number;
};

const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;
export const isIdent = (s: unknown): s is string => typeof s === "string" && IDENT.test(s);
const q = (s: string) => `"${s}"`;

/** Whether this caller passes the table's rule (owner rule also needs a signed-in account). */
export function allowed(rule: Rule, who: Who) {
  if (who.isAdmin) return true;
  if (rule === "public") return true;
  if (rule === "members" || rule === "owner") return Boolean(who.accountId);
  return false;
}

const scalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
const IDENTITY_FIELDS = new Set(["owner_id", "user_id", "account_id", "author_id", "created_by", "creator_id", "sender_id"]);
const PROTECTED_FIELDS = new Set(["id", "created_at", "updated_at", "role", "roles", "is_admin", "admin", "permissions", "balance", "credits", "wallet_balance", "verified", "is_verified", "is_moderator", "is_banned", "banned"]);

/** Builds parameterised SQL; returns an error string for invalid input. */
export function buildQuery(query: AppDbQuery, rule: Rule, who: Who, writableColumns: readonly string[] = []): { sql: string; params: unknown[] } | { error: string } {
  if (!isIdent(query.table)) return { error: "invalid_table" };
  if (!allowed(rule, who)) return { error: "forbidden" };
  const params: unknown[] = [];
  const p = (v: unknown) => { params.push(v === null ? null : String(v)); return `$${params.length}`; };
  const where = { ...(query.where ?? {}) };
  const scopeOwner = rule === "owner" && !who.isAdmin;
  if (scopeOwner) where["owner_id"] = who.accountId;
  for (const [k, v] of Object.entries(where)) if (!isIdent(k) || !scalar(v)) return { error: "invalid_where" };
  const whereSql = Object.keys(where).length
    ? " WHERE " + Object.entries(where).map(([k, v]) => (v === null ? `${q(k)} IS NULL` : `${q(k)}::text = ${p(v)}`)).join(" AND ")
    : "";
  const t = q(query.table);
  if (query.op === "select") {
    if (query.order && !isIdent(query.order)) return { error: "invalid_order" };
    const limit = Math.min(Math.max(Number(query.limit ?? 100) | 0, 1), 1000);
    const order = query.order ? ` ORDER BY ${q(query.order)} ${query.ascending === false ? "DESC" : "ASC"}` : "";
    return { sql: `SELECT * FROM ${t}${whereSql}${order} LIMIT ${limit}`, params };
  }
  if (query.op === "delete") {
    if (!whereSql) return { error: "where_required" };
    return { sql: `DELETE FROM ${t}${whereSql} RETURNING *`, params };
  }
  const values = { ...(query.values ?? {}) };
  if (!who.isAdmin) {
    const approved = new Set(writableColumns);
    if (!approved.size) return { error: "field_not_writable" };
    for (const key of Object.keys(values)) {
      // Ownership is server-stamped for owner-scoped inserts, never transferred by updates.
      if (key === "owner_id" && scopeOwner && query.op === "insert") continue;
      if (!approved.has(key) || PROTECTED_FIELDS.has(key)) return { error: "field_not_writable" };
      if (IDENTITY_FIELDS.has(key)) {
        if (query.op !== "insert" || !who.accountId) return { error: "field_not_writable" };
        values[key] = who.accountId;
      }
    }
  }
  if (scopeOwner) { if (query.op === "insert") values["owner_id"] = who.accountId; else delete values["owner_id"]; }
  const entries = Object.entries(values);
  if (!entries.length) return { error: "values_required" };
  for (const [k, v] of entries) if (!isIdent(k) || !(scalar(v) || typeof v === "object")) return { error: "invalid_values" };
  const val = (v: unknown) => (v !== null && typeof v === "object" ? p(JSON.stringify(v)) : p(v));
  if (query.op === "insert") {
    params.length = 0;
    // Values are text-bound; untyped literals let Postgres coerce to column types.
    const cols = entries.map(([k]) => q(k)).join(", ");
    const vals = entries.map(([, v]) => val(v)).join(", ");
    return { sql: `INSERT INTO ${t} (${cols}) VALUES (${vals}) RETURNING *`, params };
  }
  if (!whereSql) return { error: "where_required" };
  // Parameters must be numbered before the WHERE clause's, so rebuild in order.
  params.length = 0;
  const set = entries.map(([k, v]) => `${q(k)} = ${val(v)}`).join(", ");
  const w2 = Object.entries(where).map(([k, v]) => (v === null ? `${q(k)} IS NULL` : `${q(k)}::text = ${p(v)}`)).join(" AND ");
  return { sql: `UPDATE ${t} SET ${set} WHERE ${w2} RETURNING *`, params };
}

export async function runAppDbQuery(db: any, projectId: string, who: Who, query: AppDbQuery) {
  if (!isIdent(query?.table) || !["select", "insert", "update", "delete"].includes(query.op)) return { error: "invalid_body", status: 400 };
  const { data: r, error: ruleError } = await db.from("app_db_rules").select("read_rule, write_rule, writable_columns").eq("project_id", projectId).eq("table_name", query.table).maybeSingle();
  if (ruleError) return { error: "rules_unavailable", status: 503 };
  if (!r && !who.isAdmin) return { error: "forbidden", status: 403 };
  const rule = (query.op === "select" ? r?.read_rule : r?.write_rule) ?? "admin";
  if (!allowed(rule, who)) return { error: who.accountId ? "forbidden" : "unauthorized", status: who.accountId ? 403 : 401 };
  const built = buildQuery(query, rule, who, Array.isArray(r?.writable_columns) ? r.writable_columns : []);
  if ("error" in built) return { error: built.error, status: 400 };
  const { data, error } = await db.rpc("appdb_exec", { _project_id: projectId, _sql: built.sql, _params: built.params });
  if (error) return { error: String(error.message ?? "query_failed").slice(0, 300), status: 400 };
  return { data: data?.rows ?? [], count: Number(data?.rowCount ?? 0) };
}
