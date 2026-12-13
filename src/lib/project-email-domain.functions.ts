import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const idIn = z.object({ projectId: z.string().uuid() });

async function owned(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id, email_domain, email_domain_verified").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  return data as { id: string; email_domain: string | null; email_domain_verified: boolean };
}

/** A sending domain belongs to one project only, so owners can't verify or send as another project's domain. */
async function claimedElsewhere(db: any, domain: string, projectId: string) {
  const { data } = await db.from("projects").select("id").eq("email_domain", domain).neq("id", projectId).limit(1);
  return (data ?? []).length > 0;
}

export const getEmailDomain = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idIn.parse(d))
  .handler(async ({ data, context }) => {
    const p = await owned(context, data.projectId);
    if (!p.email_domain) return { domain: null, verified: false, status: "none", records: [] };
    const { ownedDomainState } = await import("./project-email-domain.server");
    return ownedDomainState(p.email_domain, data.projectId);
  });

export const setEmailDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idIn.extend({ domain: z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/).or(z.literal("")) }).parse(d))
  .handler(async ({ data, context }) => {
    await owned(context, data.projectId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const domain = data.domain || null;
    if (domain === "pelluxai.com" || domain?.endsWith(".pelluxai.com")) throw new Error("Use your own domain.");
    if (domain && (await claimedElsewhere(supabaseAdmin, domain, data.projectId))) throw new Error("This domain is already used by another project.");
    const { error } = await (supabaseAdmin as any).from("projects").update({ email_domain: domain, email_domain_verified: false }).eq("id", data.projectId);
    if (error) throw new Error("Could not save the domain.");
    if (!domain) return { domain: null, verified: false, status: "none", records: [] };
    const { ownedDomainState } = await import("./project-email-domain.server");
    return ownedDomainState(domain, data.projectId, { create: true });
  });

export const verifyEmailDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => idIn.parse(d))
  .handler(async ({ data, context }) => {
    const p = await owned(context, data.projectId);
    if (!p.email_domain) throw new Error("Add a domain first.");
    const { supabaseAdmin: adminDb } = await import("@/integrations/supabase/client.server");
    if (await claimedElsewhere(adminDb, p.email_domain, data.projectId)) throw new Error("This domain is already used by another project.");
    // Provider verification is requested only after the project's ownership TXT is found in public DNS.
    const { ownedDomainState } = await import("./project-email-domain.server");
    const s = await ownedDomainState(p.email_domain, data.projectId, { verify: true });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Scoped to the checked domain so a replaced address is never marked verified by an old result.
    await (supabaseAdmin as any).from("projects").update({ email_domain_verified: s.verified }).eq("id", data.projectId).eq("email_domain", p.email_domain);
    return s;
  });
