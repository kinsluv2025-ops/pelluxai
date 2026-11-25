import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idInput = z.object({ projectId: z.string().uuid() });

/** Project owner only; app databases are reached solely through service-role SQL functions. */
async function ownerDb(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const cleanErr = (e: any) => String(e?.message ?? "Query failed").slice(0, 500);

export const getAppDatabase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: row } = await db.from("app_databases").select("schema_name, created_at").eq("project_id", data.projectId).maybeSingle();
    if (!row) return { active: false as const, tables: "[]", migrations: [] as { version: number; name: string; status: string; error: string | null; applied_at: string; sql: string }[] };
    const { data: schema } = await db.rpc("appdb_schema", { _project_id: data.projectId });
    const { data: migs } = await db.from("app_db_migrations").select("version, name, status, error, applied_at, sql").eq("project_id", data.projectId).order("version", { ascending: false });
    return { active: true as const, createdAt: row.created_at as string, tables: JSON.stringify(schema ?? []), migrations: (migs ?? []) as { version: number; name: string; status: string; error: string | null; applied_at: string; sql: string }[] };
  });

export const createAppDatabase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { error } = await db.rpc("appdb_provision", { _project_id: data.projectId, _user: context.userId });
    if (error) throw new Error("Could not create the database.");
    return { ok: true };
  });

export const runAppSql = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; sql: string }) => idInput.extend({ sql: z.string().min(1).max(100_000) }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const t = Date.now();
    const { data: res, error } = await db.rpc("appdb_exec", { _project_id: data.projectId, _sql: data.sql, _params: [] });
    if (error) return { ok: false as const, error: cleanErr(error), ms: Date.now() - t };
    return { ok: true as const, json: JSON.stringify(res?.rows ?? []), rowCount: Number(res?.rowCount ?? 0), ms: Date.now() - t };
  });

export const applyAppMigration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; name: string; sql: string }) =>
    idInput.extend({ name: z.string().trim().min(1).max(80).regex(/^[\w -]+$/), sql: z.string().min(1).max(100_000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: last } = await db.from("app_db_migrations").select("version").eq("project_id", data.projectId).order("version", { ascending: false }).limit(1).maybeSingle();
    const version = (last?.version ?? 0) + 1;
    const { error } = await db.rpc("appdb_exec", { _project_id: data.projectId, _sql: data.sql, _params: [] });
    await db.from("app_db_migrations").insert({
      project_id: data.projectId, version, name: data.name, sql: data.sql, applied_by: context.userId,
      status: error ? "failed" : "applied", error: error ? cleanErr(error) : null,
    });
    if (error) throw new Error(`Migration failed and was not applied: ${cleanErr(error)}`);
    return { ok: true, version };
  });

const RULE = z.enum(["public", "members", "owner", "admin"]);
const IDENT = /^[a-z_][a-z0-9_]{0,62}$/;

export const listAppDbExtras = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: rules } = await db.from("app_db_rules").select("table_name, read_rule, write_rule, writable_columns").eq("project_id", data.projectId);
    const { data: jobs } = await db.from("app_cron_jobs").select("id, name, every_minutes, kind, target, active, next_run_at, last_run_at, last_status, last_output").eq("project_id", data.projectId).order("created_at");
    return {
      rules: (rules ?? []) as { table_name: string; read_rule: string; write_rule: string; writable_columns: string[] }[],
      jobs: (jobs ?? []) as { id: string; name: string; every_minutes: number; kind: string; target: string; active: boolean; next_run_at: string; last_run_at: string | null; last_status: string | null; last_output: string | null }[],
    };
  });

export const setAppDbRule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; table: string; read: string; write: string; writableColumns?: string[] }) =>
    idInput.extend({ table: z.string().regex(IDENT), read: RULE, write: RULE, writableColumns: z.array(z.string().regex(IDENT)).max(100).optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { error } = await db.from("app_db_rules").upsert({ project_id: data.projectId, table_name: data.table, read_rule: data.read, write_rule: data.write, ...(data.writableColumns ? { writable_columns: [...new Set(data.writableColumns)] } : {}), updated_at: new Date().toISOString() });
    if (error) throw new Error("Could not save the rule.");
    return { ok: true };
  });

export const saveAppJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; name: string; everyMinutes: number; kind: "sql" | "http"; target: string }) =>
    idInput.extend({ name: z.string().trim().min(1).max(80), everyMinutes: z.number().int().min(1).max(10080), kind: z.enum(["sql", "http"]), target: z.string().trim().min(1).max(10_000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    if (data.kind === "http") {
      const { safeJobUrl } = await import("@/lib/app-cron.server");
      if (!safeJobUrl(data.target)) throw new Error("Use a public https:// address.");
    }
    const { count } = await db.from("app_cron_jobs").select("id", { count: "exact", head: true }).eq("project_id", data.projectId);
    if ((count ?? 0) >= 20) throw new Error("An app can have up to 20 jobs.");
    const { error } = await db.from("app_cron_jobs").insert({ project_id: data.projectId, user_id: context.userId, name: data.name, every_minutes: data.everyMinutes, kind: data.kind, target: data.target });
    if (error) throw new Error("Could not save the job.");
    return { ok: true };
  });

export const updateAppJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; jobId: string; action: "pause" | "resume" | "delete" | "run" }) =>
    idInput.extend({ jobId: z.string().uuid(), action: z.enum(["pause", "resume", "delete", "run"]) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const q = db.from("app_cron_jobs");
    const scoped = (b: any) => b.eq("id", data.jobId).eq("project_id", data.projectId);
    if (data.action === "delete") await scoped(q.delete());
    else if (data.action === "run") await scoped(q.update({ next_run_at: new Date().toISOString(), active: true }));
    else await scoped(q.update({ active: data.action === "resume" }));
    return { ok: true };
  });

/** Gives every project its own database automatically; safe to call repeatedly. */
export const ensureAppDatabase = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: row } = await db.from("app_databases").select("schema_name").eq("project_id", data.projectId).maybeSingle();
    if (row) return { ok: true, created: false };
    const { error } = await db.rpc("appdb_provision", { _project_id: data.projectId, _user: context.userId });
    if (error) throw new Error("Could not create the database.");
    return { ok: true, created: true };
  });
