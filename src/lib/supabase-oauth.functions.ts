import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";
import {
  SUPABASE_CALLBACK_PATH,
  approvedSupabaseProjects,
  publicSupabaseKey,
  supabaseProjectList,
  supabaseProjectUrl,
  supabaseRefAllowed,
} from "@/lib/supabase-oauth";

const RECONNECT = "Your Supabase connection expired. Please connect Supabase again.";

function base64Url(bytes: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Whether the admin set up the Supabase OAuth app, and whether this account has connected. */
export const getSupabaseOAuthStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { supabaseOAuthConfig } = await import("@/lib/supabase-oauth.server");
    const cfg = await supabaseOAuthConfig();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("supabase_connections")
      .select("user_id, pending_project_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    // The project the connection was started from, shown only while the caller still owns it.
    let target: { id: string; name: string; supabase_url: string | null } | null = null;
    if (data?.pending_project_id) {
      const { data: project } = await context.supabase
        .from("projects")
        .select("id, name, supabase_url")
        .eq("id", data.pending_project_id)
        .eq("user_id", context.userId)
        .maybeSingle();
      target = project;
    }
    return { available: Boolean(cfg.clientId && cfg.clientSecret), connected: Boolean(data), target };
  });

/** Returns the Supabase authorize URL for a one-click connect. */
export const startSupabaseConnect = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) => z.object({ origin: z.string().url() }).parse(input))
  .handler(async ({ data, context }) => {
    const { githubCallbackOrigin } = await import("@/lib/github-origin");
    let origin: string;
    try {
      origin = githubCallbackOrigin(data.origin, process.env["NODE_ENV"] === "development");
    } catch {
      throw new Error("Supabase sign-in must start from an approved Pellux AI address.");
    }
    const { supabaseOAuthConfig } = await import("@/lib/supabase-oauth.server");
    const { clientId, clientSecret } = await supabaseOAuthConfig();
    if (!clientId || !clientSecret) throw new Error("Supabase connect is not set up yet. Ask the admin to add the Supabase keys.");
    const state = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const verifier = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const challenge = base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("supabase_oauth_states")
      .insert({ state, user_id: context.userId, code_verifier: verifier });
    if (error) throw new Error("Could not start the Supabase connection. Please try again.");
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: `${origin}${SUPABASE_CALLBACK_PATH}`,
      response_type: "code",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    return { url: `https://api.supabase.com/v1/oauth/authorize?${params}` };
  });

/** Finishes a sign-in for the signed-in account that started it; an attempt works once and only for its owner. */
export const finishSupabaseConnect = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) =>
    z.object({ origin: z.string().url(), code: z.string().min(1).max(2000), state: z.string().min(1).max(100) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { githubCallbackOrigin } = await import("@/lib/github-origin");
    let origin: string;
    try {
      origin = githubCallbackOrigin(data.origin, process.env["NODE_ENV"] === "development");
    } catch {
      throw new Error("Supabase sign-in must return to an approved Pellux AI address.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows } = await supabaseAdmin
      .from("supabase_oauth_states")
      .delete()
      .eq("state", data.state)
      .eq("user_id", context.userId)
      .select("code_verifier, created_at");
    const row = rows?.[0];
    if (!row || Date.now() - new Date(row.created_at).getTime() > 10 * 60_000) {
      throw new Error("This Supabase sign-in expired or was started from another account. Please try again.");
    }
    const { supabaseTokenRequest, saveSupabaseTokens } = await import("@/lib/supabase-oauth.server");
    const tokens = await supabaseTokenRequest({
      grant_type: "authorization_code",
      code: data.code,
      redirect_uri: `${origin}${SUPABASE_CALLBACK_PATH}`,
      code_verifier: row.code_verifier,
    });
    if (!tokens) throw new Error("Supabase did not approve the connection. Ask the admin to check the Supabase keys and callback address.");
    if (!(await saveSupabaseTokens(context.userId, tokens))) throw new Error("Could not save the connection.");
    return { ok: true };
  });

export const disconnectSupabase = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { disconnectSupabaseAccount } = await import("@/lib/supabase-connect.server");
    return disconnectSupabaseAccount(context.userId);
  });

export const openSupabaseProjectPicker = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { chooseSupabaseTarget } = await import("@/lib/supabase-connect.server");
    return chooseSupabaseTarget(context, data.projectId);
  });

/** The connected account's Supabase projects: reference, name and region only. */
export const listSupabaseProjects = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { supabaseAccess, supabaseApi } = await import("@/lib/supabase-oauth.server");
    const access = await supabaseAccess(context.userId);
    if (!access) throw new Error(RECONNECT);
    const res = await supabaseApi(access.token, "/projects");
    if (res.status === 401 || res.status === 403) throw new Error(RECONNECT);
    if (!res.ok) throw new Error("Could not load your Supabase projects. Please try again.");
    return approvedSupabaseProjects(supabaseProjectList(res.body), access.projectRefs);
  });

/** Address and public key of one of the connected account's projects. Secret keys never leave Supabase's reply. */
export const getSupabaseProjectConnection = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) => z.object({ ref: z.string().regex(/^[a-z0-9]{16,32}$/) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAccess, supabaseApi } = await import("@/lib/supabase-oauth.server");
    const access = await supabaseAccess(context.userId);
    if (!access) throw new Error(RECONNECT);
    if (!supabaseRefAllowed(data.ref, access.projectRefs)) throw new Error("That project was not approved for this Supabase connection.");
    const res = await supabaseApi(access.token, `/projects/${data.ref}/api-keys`);
    if (res.status === 401 || res.status === 403) throw new Error("Your Supabase connection can't read that project's keys. Paste the public key below instead.");
    if (!res.ok) throw new Error("Could not read that project's public key. Please try again.");
    const key = publicSupabaseKey(res.body);
    if (!key) throw new Error("That project has no public key yet. Paste it below instead.");
    return { url: supabaseProjectUrl(data.ref), key };
  });

/**
 * Lets the plain Connect Supabase link identify the signed-in account: the session this call was verified with is
 * handed to the connect address alone, for two minutes, in a cookie page scripts cannot read.
 */
export const prepareSupabaseConnect = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async () => {
    const { getRequestHeader, setCookie } = await import("@tanstack/react-start/server");
    const header = getRequestHeader("authorization") ?? "";
    if (!header.startsWith("Bearer ")) throw new Error("Your session expired. Sign in again to continue.");
    const { SUPABASE_TICKET_COOKIE, SUPABASE_CONNECT_PATH } = await import("@/lib/supabase-connect.server");
    setCookie(SUPABASE_TICKET_COOKIE, header.slice(7), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: SUPABASE_CONNECT_PATH,
      maxAge: 120,
    });
    return { ok: true };
  });
