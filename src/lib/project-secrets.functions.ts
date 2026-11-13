import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SECRET_NAME_RE, maskSecret } from "@/lib/secret-name";

const idInput = z.object({ projectId: z.string().uuid() });

async function ownerDb(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Lists saved secret names with a masked preview; full values never leave the server. */
export const listProjectSecrets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: rows, error } = await db.from("project_secrets").select("name,value,updated_at").eq("project_id", data.projectId).order("name");
    if (error) throw new Error("Could not load keys.");
    return (rows ?? []).map((r: any) => ({ name: r.name as string, preview: maskSecret(r.value as string), updatedAt: r.updated_at as string }));
  });

export const saveProjectSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; name: string; value: string }) =>
    idInput.extend({ name: z.string().regex(SECRET_NAME_RE, "Use capital letters, numbers and _ only"), value: z.string().trim().min(1).max(10000) }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { error } = await db.from("project_secrets").upsert(
      { project_id: data.projectId, name: data.name, value: data.value, updated_at: new Date().toISOString() },
      { onConflict: "project_id,name" },
    );
    if (error) throw new Error("Could not save the key.");
    return { ok: true };
  });

export const deleteProjectSecret = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; name: string }) => idInput.extend({ name: z.string().regex(SECRET_NAME_RE) }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { error } = await db.from("project_secrets").delete().eq("project_id", data.projectId).eq("name", data.name);
    if (error) throw new Error("Could not remove the key.");
    return { ok: true };
  });
