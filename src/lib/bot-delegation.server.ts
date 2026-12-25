// Keeps the Pellux trading runner off for a project whose page signs in to and controls a bot on its own
// outside service (e.g. Giftedone connected to its original service), so two bots can never trade at once.
import { liveBackendFromEnv, type LiveBackend } from "@/lib/project-live.server";

export const CLIENT_PATH = "src/integrations/supabase/client.ts";
export const DELEGATED_MESSAGE = "This app is connected to its original service, so the Pellux bot stays stopped.";

/** True when the saved connection file talks straight to an outside accounts service instead of Pellux. */
export function connectedToOutsideService(client: string | null | undefined): boolean {
  if (!client) return false;
  if (/PelluxAuth|pellux-auth\.js|project-fn\//.test(client)) return false;
  return /from\s+['"]@supabase\/supabase-js['"]/.test(client) && /createClient\s*(?:<[^>]*>)?\s*\(/.test(client);
}

export async function isDelegated(db: any, projectId: string): Promise<boolean> {
  const { data, error } = await db.from("project_files").select("content").match({ project_id: projectId, path: CLIENT_PATH }).maybeSingle();
  if (error) throw error;
  return connectedToOutsideService(data?.content);
}

export type RunnerCheck = { stopped: boolean; stoppedNow: number; lastRun: string | null };

/** Reads whether any Pellux runner of the project is still on. Changes nothing. Ask only for the project owner or the trusted scheduler. */
export async function readRunnerState(db: any, projectId: string): Promise<RunnerCheck> {
  const { data: still, error } = await db.from("project_fn_config").select("account_id").match({ project_id: projectId, config_key: "is_running", config_value: "true" });
  if (error) throw error;
  const { data: ticks } = await db.from("project_fn_config").select("config_value").match({ project_id: projectId, config_key: "last_cloud_tick" });
  const lastRun = (ticks ?? []).map((t: any) => String(t.config_value)).sort().pop() ?? null;
  return { stopped: (still ?? []).length === 0, stoppedNow: 0, lastRun };
}

/**
 * Switches off Pellux runners that are still on and records why. With an accountId only that account's runner is
 * touched: a signed-in app account must pass its own id. Only the trusted scheduler may omit it to stop the whole project.
 */
export async function confirmRunnerStopped(db: any, projectId: string, accountId?: string): Promise<RunnerCheck> {
  const now = new Date().toISOString();
  const on = { project_id: projectId, config_key: "is_running", config_value: "true", ...(accountId ? { account_id: accountId } : {}) };
  const { data: changed, error } = await db.from("project_fn_config").update({ config_value: "false", updated_at: now }).match(on).select("account_id");
  if (error) throw error;
  for (const row of changed ?? []) {
    const { error: logError } = await db.from("project_fn_stats").insert({ project_id: projectId, account_id: row.account_id, kind: "stop", data: { reason: "original_service_connected" } });
    if (logError) console.error("[bot-delegation] stop log failed");
  }
  // Read back rather than trust the update: only an empty result proves nothing is left running.
  return { ...(await readRunnerState(db, projectId)), stoppedNow: (changed ?? []).length };
}

/**
 * True when no earlier project uses the same outside service. A duplicate keeps the original's service address, so it
 * answers false until its owner connects it to a service of its own; its page keeps Start and Stop off until then.
 */
export async function ownsOutsideService(db: any, projectId: string, backend: LiveBackend): Promise<boolean> {
  const host = new URL(backend.url).host;
  const { data: files, error } = await db.from("project_files").select("project_id, content").eq("path", ".env").ilike("content", `%${host}%`).neq("project_id", projectId).limit(500);
  if (error) throw error;
  const others: string[] = (files ?? []).filter((f: any) => liveBackendFromEnv(String(f.content ?? ""))?.url === backend.url).map((f: any) => String(f.project_id));
  if (others.length === 0) return true;
  const { data: rows, error: rowsError } = await db.from("projects").select("id, created_at").in("id", [projectId, ...others]);
  if (rowsError) throw rowsError;
  const mine = (rows ?? []).find((r: any) => r.id === projectId)?.created_at;
  if (!mine) return false;
  return !(rows ?? []).some((r: any) => r.id !== projectId && String(r.created_at) <= String(mine));
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type OutsideAccount = { id: string; email: string; emailVerified: boolean };

/** Confirms the caller is signed in to the app's own outside service; returns their account there, or null. */
export async function outsideAccount(backend: LiveBackend, token: string, f: Fetch = (u, i) => fetch(u, i)): Promise<OutsideAccount | null> {
  if (!token || token.split(".").length !== 3 || token.length > 4000) return null;
  const res = await f(`${backend.url}/auth/v1/user`, { headers: { apikey: backend.key, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) return null;
  const user = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof user?.["id"] === "string" ? user["id"] : "";
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const email = typeof user?.["email"] === "string" ? user["email"].trim().toLowerCase() : "";
  return { id, email, emailVerified: Boolean(user?.["email_confirmed_at"]) };
}

/** Confirms the caller is signed in to the app's own outside service; returns their id there, or null. */
export async function outsideUserId(backend: LiveBackend, token: string, f?: Fetch): Promise<string | null> {
  return (await outsideAccount(backend, token, f))?.id ?? null;
}

/**
 * True only when the outside account has a confirmed email equal to the Pellux project owner's. Any other account at
 * the outside service is a stranger to this project and must learn nothing about its bot.
 */
export function isProjectOwnerAccount(account: OutsideAccount | null, ownerEmail: string | null | undefined): boolean {
  const owner = (ownerEmail ?? "").trim().toLowerCase();
  return !!account && account.emailVerified && owner.length > 0 && account.email === owner;
}

export { liveBackendFromEnv };
