import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idInput = z.object({ projectId: z.string().uuid() });
const providerSchema = z.enum(["lovable", "openai", "gemini", "grok"]);
export type ProjectAiProvider = z.infer<typeof providerSchema>;

const COLUMN: Record<ProjectAiProvider, string> = {
  lovable: "lovable_api_key",
  openai: "openai_api_key",
  gemini: "gemini_api_key",
  grok: "grok_api_key",
};
const LABEL: Record<ProjectAiProvider, string> = { lovable: "Lovable", openai: "OpenAI", gemini: "Google Gemini", grok: "Grok (xAI)" };

async function ownerDb(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Which provider keys this project has saved. The keys themselves never leave the server. */
export const getProjectAiKeyStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const { data: row } = await db
      .from("project_ai_keys")
      .select("lovable_api_key, openai_api_key, gemini_api_key, grok_api_key, updated_at")
      .eq("project_id", data.projectId)
      .maybeSingle();
    return {
      configured: Boolean(row?.lovable_api_key),
      lovable: Boolean(row?.lovable_api_key),
      openai: Boolean(row?.openai_api_key),
      gemini: Boolean(row?.gemini_api_key),
      grok: Boolean(row?.grok_api_key),
      updatedAt: (row?.updated_at as string | undefined) ?? null,
    };
  });

async function checkKey(provider: ProjectAiProvider, key: string) {
  const req =
    provider === "lovable"
      ? fetch("https://ai.gateway.lovable.dev/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) })
      : provider === "openai"
        ? fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) })
        : provider === "grok"
          ? fetch("https://api.x.ai/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) })
          : fetch("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20_000) });
  const res = await req.catch(() => null);
  if (!res) throw new Error(`Could not reach ${LABEL[provider]} to check the key. Try again.`);
  await res.body?.cancel();
  if (res.status === 400 || res.status === 401 || res.status === 403)
    throw new Error(`${LABEL[provider]} rejected this key. Check it and try again.`);
}

export const saveProjectAiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; apiKey: string | null; provider?: ProjectAiProvider }) =>
    idInput
      .extend({ apiKey: z.string().trim().min(20).max(500).regex(/^\S+$/).nullable(), provider: providerSchema.default("lovable") })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerDb(context, data.projectId);
    const column = COLUMN[data.provider];
    if (data.apiKey !== null) await checkKey(data.provider, data.apiKey);
    const { data: existing } = await db.from("project_ai_keys").select("project_id").eq("project_id", data.projectId).maybeSingle();
    const patch = { [column]: data.apiKey, updated_at: new Date().toISOString() };
    const { error } = existing
      ? await db.from("project_ai_keys").update(patch).eq("project_id", data.projectId)
      : data.apiKey === null
        ? { error: null }
        : await db.from("project_ai_keys").insert({ project_id: data.projectId, ...patch });
    if (error) throw new Error("Could not save the key.");
    return { configured: data.apiKey !== null, provider: data.provider };
  });
