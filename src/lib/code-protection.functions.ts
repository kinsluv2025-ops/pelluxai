import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireActiveUser } from "@/lib/active-user.server";

const id = z.object({ projectId: z.string().uuid() });

async function assertOwner(supabase: any, projectId: string, userId: string) {
  const { data } = await supabase.from("projects").select("id").eq("id", projectId).eq("user_id", userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can change code protection.");
}

export const getCodeProtection = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((i: unknown) => id.parse(i))
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase, data.projectId, context.userId);
    const { data: row } = await context.supabase
      .from("project_code_protection" as any)
      .select("hide_code, block_copy, obfuscate_publish")
      .eq("project_id", data.projectId)
      .maybeSingle();
    const r = row as any;
    return {
      hideCode: r?.hide_code ?? true,
      blockCopy: r?.block_copy ?? true,
      obfuscatePublish: r?.obfuscate_publish ?? false,
    };
  });

export const saveCodeProtection = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((i: unknown) =>
    id.extend({ hideCode: z.boolean(), blockCopy: z.boolean(), obfuscatePublish: z.boolean() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertOwner(context.supabase, data.projectId, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin.from("project_code_protection" as any) as any).upsert({
      project_id: data.projectId,
      user_id: context.userId,
      hide_code: data.hideCode,
      block_copy: data.blockCopy,
      obfuscate_publish: data.obfuscatePublish,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Could not save code protection.");
    return { ok: true };
  });
