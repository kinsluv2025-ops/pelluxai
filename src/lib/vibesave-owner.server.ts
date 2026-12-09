import { createClient, type User } from "@supabase/supabase-js";

export const VIBESAVE_OWNER_PROJECT = "4cbbd551-5c10-459f-816c-90bfaa1ef40a";
const OWNER_EMAIL = "kinsluv2025@gmail.com";

export async function verifyVibeSaveOwner(db: any, user: Pick<User, "id" | "email" | "email_confirmed_at"> | null) {
  if (!user?.email_confirmed_at || user.email?.toLowerCase() !== OWNER_EMAIL) return false;
  const { data, error } = await db.from("projects").select("user_id").eq("id", VIBESAVE_OWNER_PROJECT).maybeSingle();
  return !error && data?.user_id === user.id;
}

/** Only a verified workspace owner can obtain the app owner identity; this is not visitor registration. */
export async function vibeSaveOwnerSession(
  input: { workspaceToken: string } | { email: string; password: string },
  config: { url: string; key: string },
) {
  const client = createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (request, init) => {
      const headers = new Headers(init?.headers);
      if (config.key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${config.key}`) headers.delete("Authorization");
      headers.set("apikey", config.key);
      return fetch(request, { ...init, headers });
    } },
  });
  let user: User | null = null;
  if ("workspaceToken" in input) {
    const result = await client.auth.getUser(input.workspaceToken);
    if (!result.error) user = result.data.user;
  } else {
    if (input.email.toLowerCase() !== OWNER_EMAIL) throw new Error("Wrong details or password.");
    const result = await client.auth.signInWithPassword(input);
    if (!result.error) user = result.data.user;
  }
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  if (!user || !(await verifyVibeSaveOwner(db, user))) throw new Error("Wrong details or password.");
  const { data: existing, error: readError } = await db.from("project_accounts").select("id,email_verified,display_name")
    .eq("project_id", VIBESAVE_OWNER_PROJECT).eq("email", OWNER_EMAIL).maybeSingle();
  if (readError) throw new Error("Owner sign-in is temporarily unavailable.");
  let accountId = existing?.id;
  if (!accountId) {
    const { data, error } = await db.from("project_accounts").insert({
      project_id: VIBESAVE_OWNER_PROJECT, email: OWNER_EMAIL, provider: "pellux-owner", email_verified: true,
      display_name: "Owner",
    }).select("id").single();
    if (error || !data?.id) throw new Error("Owner sign-in is temporarily unavailable.");
    accountId = data.id;
  } else if (!existing?.email_verified) {
    // The already-confirmed workspace email proves this same owner's address; no user-provided metadata is trusted.
    const { error } = await db.from("project_accounts").update({ email_verified: true })
      .eq("id", accountId).eq("project_id", VIBESAVE_OWNER_PROJECT).eq("email", OWNER_EMAIL);
    if (error) throw new Error("Owner sign-in is temporarily unavailable.");
  }
  const { createSession } = await import("@/lib/project-auth.server");
  return { token: await createSession(VIBESAVE_OWNER_PROJECT, accountId), user: {
    id: accountId, email: OWNER_EMAIL, displayName: existing?.display_name || "Owner", provider: "pellux-owner", phone: null,
  } };
}