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
    const provider = String(claims.app_metadata?.provider ?? "");
    // Only accept identities whose email was proven by an OAuth provider; never email/password claims.
    if (!provider || provider === "email" || provider === "phone") throw new Error("Use Google or Apple sign-in to link this project account.");
    const { data: u } = await context.supabase.auth.getUser();
    const user = u?.user;
    if (!user || user.email?.toLowerCase() !== email.toLowerCase() || !user.email_confirmed_at) {
      throw new Error("This sign-in email is not verified.");
    }
    const name = claims.user_metadata?.full_name ?? claims.user_metadata?.name ?? null;
    const auth = await import("@/lib/project-auth.server");
    if (!(await auth.projectExists(data.projectId))) throw new Error("Unknown project");
    return auth.linkSocial(data.projectId, email, provider, name, data.nonce);
  });

async function ownerAdmin(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

/** Project admin panel: list the people who signed up to this project's app. */
export const listProjectAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerAdmin(context, data.projectId);
    const { data: rows, error } = await db
      .from("project_accounts")
      .select("id, email, phone, provider, display_name, created_at, last_sign_in_at")
      .eq("project_id", data.projectId)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error("Could not load accounts.");
    return (rows ?? []) as { id: string; email: string | null; phone: string | null; provider: string; display_name: string | null; created_at: string; last_sign_in_at: string | null }[];
  });

/** Project admin panel: remove an account and sign it out everywhere. */
export const deleteProjectAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string; accountId: string }) =>
    z.object({ projectId: z.string().uuid(), accountId: z.string().uuid() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerAdmin(context, data.projectId);
    await db.from("project_sessions").delete().eq("account_id", data.accountId).eq("project_id", data.projectId);
    const { error } = await db.from("project_accounts").delete().eq("id", data.accountId).eq("project_id", data.projectId);
    if (error) throw new Error("Could not remove the account.");
    return { ok: true };
  });

/** Project admin panel: sign every user out of this project's app. */
export const signOutAllProjectAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerAdmin(context, data.projectId);
    const { error } = await db.from("project_sessions").delete().eq("project_id", data.projectId);
    if (error) throw new Error("Could not sign users out.");
    return { ok: true };
  });

/** Project settings → Auth: sign-in methods and the owner's own Google keys (secret never returned). */
export const getProjectAuthSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const db = await ownerAdmin(context, data.projectId);
    const { data: r } = await db.from("project_auth_settings").select("*").eq("project_id", data.projectId).maybeSingle();
    return {
      email: r?.email_enabled ?? true,
      phone: r?.phone_enabled ?? true,
      google: r?.google_enabled ?? true,
      apple: r?.apple_enabled ?? true,
      googleClientId: (r?.google_client_id as string | null) ?? "",
      hasGoogleSecret: Boolean(r?.google_client_secret),
      requireEmailVerification: Boolean(r?.require_email_verification),
      twilioAccountSid: (r?.twilio_account_sid as string | null) ?? "",
      twilioFrom: (r?.twilio_from as string | null) ?? "",
      hasTwilioToken: Boolean(r?.twilio_auth_token),
      appleServicesId: (r?.apple_services_id as string | null) ?? "",
      appleTeamId: (r?.apple_team_id as string | null) ?? "",
      appleKeyId: (r?.apple_key_id as string | null) ?? "",
      hasAppleKey: Boolean(r?.apple_private_key),
    };
  });

export const saveProjectAuthSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: {
    projectId: string; email: boolean; phone: boolean; google: boolean; apple: boolean;
    googleClientId: string; googleClientSecret?: string; clearGoogle?: boolean; requireEmailVerification?: boolean;
    twilioAccountSid?: string; twilioAuthToken?: string; twilioFrom?: string;
    appleServicesId?: string; appleTeamId?: string; appleKeyId?: string; applePrivateKey?: string;
  }) =>
    z.object({
      projectId: z.string().uuid(),
      email: z.boolean(), phone: z.boolean(), google: z.boolean(), apple: z.boolean(),
      googleClientId: z.string().trim().max(200).transform((v) => v.replace(/^(client\s*)?id[:\s]*(?=\d)/i, "")).refine((v) => !v || /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(v), "Client ID should look like 1234-abc.apps.googleusercontent.com"),
      googleClientSecret: z.string().trim().max(200).optional(),
      clearGoogle: z.boolean().optional(),
      requireEmailVerification: z.boolean().optional(),
      twilioAccountSid: z.string().trim().max(64).refine((v) => !v || /^AC[0-9a-f]{32}$/i.test(v), "Twilio Account SID starts with AC and has 34 characters").optional(),
      twilioAuthToken: z.string().trim().max(128).optional(),
      twilioFrom: z.string().trim().max(64).refine((v) => !v || /^\+[1-9]\d{6,14}$/.test(v) || /^MG[0-9a-f]{32}$/i.test(v), "Use a phone number like +15551234567 or a Messaging Service SID (MG...)").optional(),
      appleServicesId: z.string().trim().max(200).optional(),
      appleTeamId: z.string().trim().max(20).refine((v) => !v || /^[A-Z0-9]{10}$/.test(v), "Team ID has 10 letters and numbers").optional(),
      appleKeyId: z.string().trim().max(20).refine((v) => !v || /^[A-Z0-9]{10}$/.test(v), "Key ID has 10 letters and numbers").optional(),
      applePrivateKey: z.string().trim().max(4000).refine((v) => !v || v.includes("BEGIN PRIVATE KEY"), "Paste the whole .p8 file, including the BEGIN PRIVATE KEY line").optional(),
    }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const db = await ownerAdmin(context, data.projectId);
    const row: Record<string, unknown> = {
      project_id: data.projectId,
      email_enabled: data.email, phone_enabled: data.phone, google_enabled: data.google, apple_enabled: data.apple,
      google_client_id: data.clearGoogle ? null : data.googleClientId || null,
      require_email_verification: data.requireEmailVerification ?? false,
      updated_at: new Date().toISOString(),
    };
    if (data.twilioAccountSid !== undefined) row["twilio_account_sid"] = data.twilioAccountSid || null;
    if (data.twilioFrom !== undefined) row["twilio_from"] = data.twilioFrom || null;
    if (data.twilioAuthToken) row["twilio_auth_token"] = data.twilioAuthToken;
    if (data.appleServicesId !== undefined) row["apple_services_id"] = data.appleServicesId || null;
    if (data.appleTeamId !== undefined) row["apple_team_id"] = data.appleTeamId || null;
    if (data.appleKeyId !== undefined) row["apple_key_id"] = data.appleKeyId || null;
    if (data.applePrivateKey) row["apple_private_key"] = data.applePrivateKey;
    const { data: cur } = await db.from("project_auth_settings").select("*").eq("project_id", data.projectId).maybeSingle();
    const merged = { ...(cur ?? {}), ...row };
    const { twilioReady, appleReady } = await import("@/lib/project-auth.server");
    if (data.phone && !twilioReady(merged)) throw new Error("Add your Twilio Account SID, Auth Token and sending number to turn on phone sign-in.");
    if (data.apple && !appleReady(merged)) throw new Error("Add your Apple Services ID, Team ID, Key ID and .p8 key to turn on Apple sign-in.");
    if (data.clearGoogle) row["google_client_secret"] = null;
    else if (data.googleClientSecret) row["google_client_secret"] = data.googleClientSecret;
    const { error } = await db.from("project_auth_settings").upsert(row, { onConflict: "project_id" });
    if (error) throw new Error("Could not save sign-in settings.");
    return { ok: true };
  });
