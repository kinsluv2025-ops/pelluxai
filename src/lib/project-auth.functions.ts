import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** After Google/Apple sign-in on pelluxai.com, links that verified email to a project's account. */
export const linkProjectSocialAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; nonce?: string }) =>
    z.object({ projectId: z.string().uuid(), nonce: z.string().regex(/^[a-f0-9]{32,64}$/).optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const claims = context.claims as any;
    const email = typeof claims.email === "string" ? claims.email : null;
    if (!email) throw new Error("This account has no email address.");
    const provider = String(claims.app_metadata?.provider ?? "google");
    const name = claims.user_metadata?.full_name ?? claims.user_metadata?.name ?? null;
    const auth = await import("@/lib/project-auth.server");
    if (!(await auth.projectExists(data.projectId))) throw new Error("Unknown project");
    return auth.linkSocial(data.projectId, email, provider, name, data.nonce);
  });
