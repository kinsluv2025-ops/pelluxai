import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idInput = z.object({ projectId: z.string().uuid() });

async function ownerDb(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Whether this project has its own Lovable key saved. The key itself never leaves the server. */
export const getProjectAiKeyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: row } = await db.from("project_ai_keys").select("updated_at").eq("project_id", data.projectId).maybeSingle();
    return { configured: Boolean(row), updatedAt: (row?.updated_at as string | undefined) ?? null };
  });

export const saveProjectAiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; apiKey: string | null }) =>
    idInput.extend({ apiKey: z.string().trim().min(20).max(500).regex(/^\S+$/).nullable() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    if (data.apiKey === null) {
      await db.from("project_ai_keys").delete().eq("project_id", data.projectId);
      return { configured: false };
    }
    // Check the key against the gateway before saving so typos are caught right away.
    const test = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${data.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-2.5-flash-lite", messages: [{ role: "user", content: "ok" }], max_tokens: 1 }),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!test) throw new Error("Could not reach Lovable to check the key. Try again.");
    await test.body?.cancel();
    if (test.status === 401 || test.status === 403) throw new Error("Lovable rejected this key. Check it and try again.");
    const { error } = await db
      .from("project_ai_keys")
      .upsert({ project_id: data.projectId, lovable_api_key: data.apiKey, updated_at: new Date().toISOString() });
    if (error) throw new Error("Could not save the key.");
    return { configured: true };
  });
