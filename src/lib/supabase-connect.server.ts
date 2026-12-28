// The Connect Supabase link: /api/supabase/connect -> Supabase -> /api/supabase/callback -> /build/supabase,
// then /api/supabase/select. Tokens and the client secret stay on the server; the browser only gets redirects.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { isSuspended } from "@/lib/active-user.server";
import { authenticateRequest } from "@/lib/auth.server";
import { clientFile } from "@/lib/cloud-client-file";
import {
  SUPABASE_PICKER_PATH,
  cookieValue,
  publicSupabaseKey,
  supabaseAuthorizeUrl,
  supabaseProjectUrl,
  supabaseRefAllowed,
} from "@/lib/supabase-oauth";

export const SUPABASE_CONNECT_PATH = "/api/supabase/connect";
export const SUPABASE_TICKET_COOKIE = "pellux_sb_ticket";
const FLOW_PATH = "/api/supabase";
const STATE_COOKIE = "pellux_sb_state";
const VERIFIER_COOKIE = "pellux_sb_verifier";
const TEN_MINUTES = 600;

const setCookie = (name: string, value: string, maxAge: number, path: string) =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
const clearFlowCookies = () => [setCookie(STATE_COOKIE, "", 0, FLOW_PATH), setCookie(VERIFIER_COOKIE, "", 0, FLOW_PATH)];

function redirectTo(location: string, cookies: string[] = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64Url(bytes.buffer);
}

function base64Url(bytes: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Caller = { supabase: SupabaseClient<Database>; userId: string };

/** Ownership is read through the caller's own session, before any privileged work. */
async function ownedProject(auth: Caller, projectId: string) {
  const { data } = await auth.supabase.from("projects").select("id, name").eq("id", projectId).eq("user_id", auth.userId).maybeSingle();
  return data;
}

/** Disconnect account access, never the saved app credentials or data. */
export async function disconnectSupabaseAccount(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error: stateError } = await supabaseAdmin.from("supabase_oauth_states").delete().eq("user_id", userId);
  if (stateError) throw new Error("Could not disconnect Supabase. Please try again.");
  const { error } = await supabaseAdmin.from("supabase_connections").delete().eq("user_id", userId);
  if (error) throw new Error("Could not disconnect Supabase. Please try again.");
  return { ok: true };
}

/** Reopen the approved picker for an owned project without changing its backend. */
export async function chooseSupabaseTarget(auth: Caller, projectId: string) {
  if (!(await ownedProject(auth, projectId))) throw new Error("This project was not found.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("supabase_connections")
    .update({ pending_project_id: projectId }).eq("user_id", auth.userId).select("user_id");
  if (error || !data?.length) throw new Error("Connect your Supabase account first.");
  return { ok: true };
}

/**
 * True only for a navigation started by our own page. The sign-in ticket is a cookie, which a browser also sends
 * when another site opens this address, so the ticket counts only when the browser says the request is same-origin.
 */
export function startedByOwnPage(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const from = request.headers.get("origin") ?? request.headers.get("referer");
  if (!from) return false;
  try {
    return new URL(from).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

/** GET /api/supabase/connect?project=<Pellux project id> */
export async function supabaseConnectStart(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const ticket = startedByOwnPage(request) ? cookieValue(request.headers.get("cookie"), SUPABASE_TICKET_COOKIE) : null;
  const spent = [setCookie(SUPABASE_TICKET_COOKIE, "", 0, SUPABASE_CONNECT_PATH)];
  const signedRequest =
    !request.headers.get("authorization") && ticket
      ? new Request(request.url, { headers: { authorization: `Bearer ${ticket}` } })
      : request;
  const wanted = url.searchParams.get("project") ?? "";
  const projectId = UUID.test(wanted) ? wanted : "";
  const { supabaseOAuthConfig, supabaseReturnAddress } = await import("@/lib/supabase-oauth.server");
  const redirectUri = supabaseReturnAddress(request.url);
  // Supabase returns to one fixed address, and the cookies set here are only sent back to this host: started
  // anywhere else, the attempt moves to the Projects page on that address first (once, so it can never loop).
  const home = new URL(redirectUri).origin;
  if (url.origin !== home) {
    if (url.searchParams.get("hop")) return redirectTo("/build?supabase=failed", spent);
    return redirectTo(`${home}/build?supabase=connect&hop=1${projectId ? `&project=${projectId}` : ""}`, spent);
  }
  const auth = await authenticateRequest(signedRequest).catch(() => null);
  // A plain link, or one opened from another site, carries no session: the Projects page asks the person to
  // confirm there, so nothing starts without their own click.
  if (!auth) {
    if (url.searchParams.get("from") === "build") return redirectTo("/build?supabase=signin", spent);
    return redirectTo(`/build?supabase=connect${projectId ? `&project=${projectId}` : ""}`, spent);
  }
  if (await isSuspended(auth.supabase, auth.userId)) return redirectTo("/build?supabase=failed", spent);
  // The connection starts from one project the account owns; the pick is later saved to that project only.
  if (!projectId || !(await ownedProject(auth, projectId))) return redirectTo("/build?supabase=project", spent);

  const { clientId, clientSecret } = await supabaseOAuthConfig();
  if (!clientId || !clientSecret) return redirectTo("/build?supabase=setup", spent);

  const state = randomToken();
  const verifier = randomToken();
  const challenge = base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin
    .from("supabase_oauth_states")
    .delete()
    .eq("user_id", auth.userId)
    .lt("created_at", new Date(Date.now() - TEN_MINUTES * 1000).toISOString());
  // The cookies tie the return to this browser; the row ties it to this account, so neither can be swapped.
  const { error } = await supabaseAdmin.from("supabase_oauth_states").insert({ state, user_id: auth.userId, code_verifier: verifier, project_id: projectId });
  if (error) return redirectTo("/build?supabase=failed", spent);

  return redirectTo(supabaseAuthorizeUrl({ clientId, redirectUri, state, challenge }), [
    ...spent,
    setCookie(STATE_COOKIE, state, TEN_MINUTES, FLOW_PATH),
    setCookie(VERIFIER_COOKIE, verifier, TEN_MINUTES, FLOW_PATH),
  ]);
}

/**
 * GET /api/supabase/callback: checks the return belongs to this browser, then hands the one-time code to the picker
 * page. The exchange itself runs in supabaseConnectComplete for the signed-in account, so an approval can never be
 * saved on an account that has since signed out or been replaced by another one in the same browser.
 */
export async function supabaseConnectFinish(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const cookies = request.headers.get("cookie");
  const done = clearFlowCookies();
  if (query.get("error") === "access_denied") return redirectTo("/build", done);
  const state = query.get("state") ?? "";
  const code = query.get("code") ?? "";
  const savedState = cookieValue(cookies, STATE_COOKIE) ?? "";
  if (!state || state.length > 100 || !savedState || !sameText(state, savedState)) return redirectTo("/build?supabase=failed", done);
  if (query.get("error") || !code || code.length > 2000 || !cookieValue(cookies, VERIFIER_COOKIE)) return redirectTo("/build?supabase=failed", done);
  return redirectTo(`${SUPABASE_PICKER_PATH}?${new URLSearchParams({ code, state })}`);
}

type CompleteResult = { ok: true } | { ok: false; status: number; error: string };

/** POST /api/supabase/finish: exchanges the code for the signed-in account that started the attempt, once. */
export async function supabaseConnectComplete(
  request: Request,
  auth: Caller,
  input: { code: string; state: string },
): Promise<{ result: CompleteResult; cookies: string[] }> {
  const cookies = request.headers.get("cookie");
  const done = clearFlowCookies();
  const no = (status: number, error: string) => ({ result: { ok: false as const, status, error }, cookies: done });
  const retry = "This Supabase sign-in expired or was started from another account. Please try again.";
  const savedState = cookieValue(cookies, STATE_COOKIE) ?? "";
  const verifier = cookieValue(cookies, VERIFIER_COOKIE) ?? "";
  if (!savedState || !verifier || !sameText(input.state, savedState)) return no(400, retry);

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // One use, and only by its starter: the attempt is removed before anything is exchanged.
  const { data: rows } = await supabaseAdmin
    .from("supabase_oauth_states")
    .delete()
    .eq("state", input.state)
    .eq("user_id", auth.userId)
    .select("user_id, code_verifier, created_at, project_id");
  const row = rows?.[0];
  if (!row || Date.now() - new Date(row.created_at).getTime() > TEN_MINUTES * 1000) return no(400, retry);
  if (!sameText(row.code_verifier, verifier)) return no(400, retry);

  const { supabaseApi, supabaseReturnAddress, supabaseTokenRequest, saveSupabaseTokens } = await import("@/lib/supabase-oauth.server");
  const tokens = await supabaseTokenRequest({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: supabaseReturnAddress(request.url),
    code_verifier: verifier,
  });
  if (!tokens) return no(502, "Supabase did not approve the connection. Please try again.");
  if (!(await saveSupabaseTokens(auth.userId, tokens))) return no(500, "Could not save the connection.");
  const { error: targetError } = await supabaseAdmin
    .from("supabase_connections")
    .update({ pending_project_id: row.project_id })
    .eq("user_id", auth.userId);
  if (targetError) return no(500, "Could not save the connection.");

  // A connection Supabase will not list projects for is not kept; the picker reads the approved list itself.
  const projects = await supabaseApi(tokens.accessToken, "/projects");
  if (projects.status === 401 || projects.status === 403) {
    await supabaseAdmin.from("supabase_connections").delete().eq("user_id", auth.userId);
    return no(502, "Supabase did not allow this connection to list projects. Please try again.");
  }
  return { result: { ok: true }, cookies: done };
}

type SelectResult =
  | { ok: true; projectId: string; projectName: string; url: string; appUpdated: boolean }
  | { ok: false; status: number; error: string };

/** POST /api/supabase/select: saves the address and public key of an approved Supabase project on the Pellux project the connection was started from. */
export async function supabaseSelectProject(auth: Caller, input: { ref: string; projectId: string }): Promise<SelectResult> {
  const no = (status: number, error: string): SelectResult => ({ ok: false, status, error });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: connection } = await supabaseAdmin
    .from("supabase_connections")
    .select("pending_project_id")
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (!connection) return no(409, "Your Supabase connection expired. Please connect Supabase again.");
  if (!connection.pending_project_id) return no(400, "Start Connect Supabase from one of your projects first.");
  const project = await ownedProject(auth, connection.pending_project_id);
  if (!project) return no(404, "The project this connection was started from was not found.");

  if (project.id !== input.projectId) return no(409, "The selected Pellux project changed in another tab. Reopen Switch Supabase project and try again.");

  const { supabaseAccess, supabaseApi } = await import("@/lib/supabase-oauth.server");
  const access = await supabaseAccess(auth.userId);
  if (!access) return no(409, "Your Supabase connection expired. Please connect Supabase again.");
  if (!supabaseRefAllowed(input.ref, access.projectRefs)) return no(403, "That project was not approved for this Supabase connection.");

  const { data: current } = await supabaseAdmin
    .from("project_secrets")
    .select("value")
    .eq("project_id", project.id)
    .eq("name", "CLOUD_BACKEND_REF")
    .maybeSingle();
  if (current?.value && current.value !== input.ref) return no(409, "This Pellux project already has a backend connected.");

  const res = await supabaseApi(access.token, `/projects/${input.ref}/api-keys`);
  if (res.status === 401 || res.status === 403) return no(403, "Your Supabase connection can't read that project's keys.");
  if (!res.ok) return no(502, "Could not read that project's public key. Please try again.");
  // Only the publishable key is taken from the reply; secret keys are dropped here and never stored or returned.
  const key = publicSupabaseKey(res.body);
  if (!key) return no(422, "That project has no public key yet.");
  const url = supabaseProjectUrl(input.ref);

  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("project_secrets").upsert(
    [
      { project_id: project.id, name: "CLOUD_BACKEND_URL", value: url, updated_at: now },
      { project_id: project.id, name: "CLOUD_BACKEND_ANON_KEY", value: key, updated_at: now },
      { project_id: project.id, name: "CLOUD_BACKEND_REF", value: input.ref, updated_at: now },
    ],
    { onConflict: "project_id,name" },
  );
  if (error) return no(500, "Could not save the connection.");

  // Apps built here keep their connection in one file; it is refreshed only when the app already has it.
  const path = "src/lib/supabase.ts";
  const { data: file } = await supabaseAdmin.from("project_files").select("id").eq("project_id", project.id).eq("path", path).maybeSingle();
  let appUpdated = false;
  if (file) {
    const { error: fileError } = await supabaseAdmin
      .from("project_files")
      .update({ content: clientFile(url, key), updated_at: now })
      .eq("id", file.id);
    appUpdated = !fileError;
  }
  return { ok: true, projectId: project.id, projectName: project.name, url, appUpdated };
}
