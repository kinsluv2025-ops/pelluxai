import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idInput = z.object({ projectId: z.string().uuid() });
const tableName = z.string().regex(/^_?[a-z][a-z0-9_]{0,62}$/);

/** Project owners only; rows live in the service-role-only app row store. */
async function ownerDb(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export const listAppTables = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: rows, error } = await db.from("project_app_rows").select("tbl").eq("project_id", data.projectId).limit(20000);
    if (error) throw new Error("Could not load tables.");
    const counts = new Map<string, number>();
    for (const r of rows ?? []) counts.set(r.tbl, (counts.get(r.tbl) ?? 0) + 1);
    return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  });

export const listAppRows = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; table: string; page?: number }) =>
    idInput.extend({ table: tableName, page: z.number().int().min(0).max(1000).default(0) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const from = data.page * 50;
    const { data: rows, error, count } = await db
      .from("project_app_rows")
      .select("id, owner, data, created_at", { count: "exact" })
      .eq("project_id", data.projectId)
      .eq("tbl", data.table)
      .order("created_at", { ascending: false })
      .range(from, from + 49);
    if (error) throw new Error("Could not load rows.");
    // Row data is returned as JSON text so any shape survives server-function serialization.
    return { rows: ((rows ?? []) as any[]).map((r): { id: string; json: string; created_at: string } => ({ id: r.id as string, json: JSON.stringify(r.data ?? {}, null, 2), created_at: r.created_at as string })), total: (count ?? 0) as number };
  });

export const updateAppRow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; rowId: string; json: string }) =>
    idInput.extend({ rowId: z.string().uuid(), json: z.string().max(200_000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    let parsed: unknown;
    try { parsed = JSON.parse(data.json); } catch { throw new Error("That isn't valid JSON."); }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("A row must be a JSON object.");
    const { error } = await db.from("project_app_rows").update({ data: parsed, updated_at: new Date().toISOString() }).eq("id", data.rowId).eq("project_id", data.projectId);
    if (error) throw new Error("Could not save the row.");
    return { ok: true };
  });

export const deleteAppRow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; rowId: string }) => idInput.extend({ rowId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { error } = await db.from("project_app_rows").delete().eq("id", data.rowId).eq("project_id", data.projectId);
    if (error) throw new Error("Could not delete the row.");
    return { ok: true };
  });
