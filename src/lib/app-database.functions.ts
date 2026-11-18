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
