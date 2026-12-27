import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { cloudConnectionSchema } from "./cloud-connection";
import { hasVibeSaveCloud, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud";

const idInput = z.object({ projectId: z.string().uuid() });
const API = "https://api.supabase.com/v1";
const N = { ref: "CLOUD_BACKEND_REF", url: "CLOUD_BACKEND_URL", key: "CLOUD_BACKEND_ANON_KEY" };

/** Owner check through the caller's own session; admin client is loaded only afterwards. */
async function ownerAdmin(context: any, projectId: string) {
  const { data } = await context.supabase.from("projects").select("id, name").eq("id", projectId).eq("user_id", context.userId).maybeSingle();
  if (!data) throw new Error("Only the project owner can do this.");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { db: supabaseAdmin as any, project: data as { id: string; name: string } };
}

/** Admin-saved keys first, then server environment. */
async function mgmtKeys() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await (supabaseAdmin as any).from("provider_credentials").select("kind, api_key").in("kind", ["cloud_mgmt_token", "cloud_org_slug"]);
  const m = Object.fromEntries((data ?? []).map((r: any) => [r.kind, r.api_key]));
  return { token: (m["cloud_mgmt_token"] as string) || process.env["PELLUX_CLOUD_MGMT_TOKEN"], org: (m["cloud_org_slug"] as string) || process.env["PELLUX_CLOUD_ORG_SLUG"] };
}

async function mgmt() {
  const { token, org } = await mgmtKeys();
  if (!token || !org) throw new Error("Cloud setup is not configured yet. Add the management credentials in Admin → API keys.");
  return { token, org };
}

async function readSecrets(db: any, projectId: string) {
  const { data } = await db.from("project_secrets").select("name, value").eq("project_id", projectId).in("name", Object.values(N));
  const m = Object.fromEntries((data ?? []).map((r: any) => [r.name, r.value]));
  return { ref: m[N.ref] as string | undefined, url: m[N.url] as string | undefined, key: m[N.key] as string | undefined };
}

async function saveSecret(db: any, projectId: string, name: string, value: string) {
  const { error } = await db.from("project_secrets").upsert({ project_id: projectId, name, value, updated_at: new Date().toISOString() }, { onConflict: "project_id,name" });
  if (error) throw new Error("Could not save cloud connection.");
}

function password() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/[^a-zA-Z0-9]/g, "") + "Aa1!";
}

const clientFile = (url: string, key: string) => `import { createClient } from "@supabase/supabase-js";

// Connected automatically by Pellux Cloud. The publishable key is safe in browser code.
export const SUPABASE_URL = ${JSON.stringify(url)};
export const SUPABASE_ANON_KEY = ${JSON.stringify(key)};
export const isBackendConfigured = true;
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
`;

export const getCloudBackend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string }) => idInput.parse(i))
  .handler(async ({ data, context }) => {
    const { db } = await ownerAdmin(context, data.projectId);
    const s = await readSecrets(db, data.projectId);
    const { data: cloudFiles } = await db.from("project_files").select("path, content").eq("project_id", data.projectId).eq("path", VIBESAVE_CLOUD_PATH);
    if (hasVibeSaveCloud(cloudFiles ?? [])) return { status: "ready" as const, configured: true, shared: true };
    const mk = await mgmtKeys();
    const configured = Boolean(mk.token && mk.org);
    if (!s.ref) return { status: "none" as const, configured };
    if (s.url && s.key) return { status: "ready" as const, configured };
    // Still starting: check health, then fetch keys and wire the app.
    const { token } = await mgmt();
    const h = await fetch(`${API}/projects/${s.ref}`, { headers: { Authorization: `Bearer ${token}` } });
    const info = h.ok ? await h.json() : null;
    if (info?.status !== "ACTIVE_HEALTHY") return { status: "starting" as const, configured };
    const k = await fetch(`${API}/projects/${s.ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${token}` } });
    if (!k.ok) return { status: "starting" as const, configured };
    const keys: any[] = await k.json();
    const anon = keys.find((x) => x.type === "publishable")?.api_key || keys.find((x) => x.name === "anon")?.api_key;
    if (!anon) return { status: "starting" as const, configured };
    const url = `https://${s.ref}.supabase.co`;
    await saveSecret(db, data.projectId, N.url, url);
    await saveSecret(db, data.projectId, N.key, anon);
    const files = [
      { path: "src/lib/supabase.ts", content: clientFile(url, anon) },
      { path: ".env", content: `VITE_SUPABASE_URL=${url}\nVITE_SUPABASE_ANON_KEY=${anon}\n` },
    ];
    await db.from("project_files").upsert(
      files.map((f) => ({ project_id: data.projectId, user_id: context.userId, path: f.path, content: f.content, updated_at: new Date().toISOString() })),
      { onConflict: "project_id,path" },
    );
    return { status: "ready" as const, configured };
  });

export const connectCloudBackend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { projectId: string; url: string; key: string }) => cloudConnectionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { db } = await ownerAdmin(context, data.projectId);
    const existing = await readSecrets(db, data.projectId);
    if (existing.ref) throw new Error("This project already has a cloud connection.");
    // Cap connection checks per project so the check can't be used to probe many cloud projects.
    const { data: tries } = await db.from("project_secrets").select("value").eq("project_id", data.projectId).eq("name", "CLOUD_CONNECT_ATTEMPTS").maybeSingle();
    const hour = Math.floor(Date.now() / 3_600_000);
    const [h, n] = String(tries?.value ?? "").split(":").map(Number);
    const count = h === hour ? (n ?? 0) : 0;
    if (count >= 5) throw new Error("Too many connection attempts. Try again in an hour.");
    await saveSecret(db, data.projectId, "CLOUD_CONNECT_ATTEMPTS", `${hour}:${count + 1}`);
    let response: Response;
    try {
      response = await fetch(`${data.url}/auth/v1/settings`, {
        headers: { apikey: data.key }, redirect: "error", signal: AbortSignal.timeout(10000),
      });
    } catch { throw new Error("Could not reach this cloud account. Check its address and try again."); }
    if (!response.ok) throw new Error("Cloud connection was rejected. Check the address and public key.");
    const { error } = await db.from("project_files").upsert({
      project_id: data.projectId, user_id: context.userId, path: "src/lib/supabase.ts",
      content: clientFile(data.url, data.key), updated_at: new Date().toISOString(),
    }, { onConflict: "project_id,path" });
    if (error) throw new Error("Could not save the app's cloud client.");
    await saveSecret(db, data.projectId, N.url, data.url);
    await saveSecret(db, data.projectId, N.key, data.key);
    await saveSecret(db, data.projectId, N.ref, new URL(data.url).hostname.split(".")[0] ?? "");
    return { ok: true };
  });

export const provisionCloudBackend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string; region?: "americas" | "emea" | "apac" }) =>
    idInput.extend({ region: z.enum(["americas", "emea", "apac"]).optional() }).parse(i),
  )
  .handler(async ({ data, context }) => {
    const { db, project } = await ownerAdmin(context, data.projectId);
    // Creating a backend spends the shared organization's resources, so only the verified platform admin may do it.
    const { data: who } = await db.auth.admin.getUserById(context.userId);
    const { isOwnerEmail } = await import("@/lib/admin-owner");
    const { data: roleRows } = await db.from("user_roles").select("role, created_by").eq("user_id", context.userId).in("role", ["SUPER_ADMIN", "ADMIN"]);
    const { activeRoleRows } = await import("@/lib/role-issuer.server");
    const roles = await activeRoleRows(db, context.userId, roleRows ?? []);
    if (!isOwnerEmail(who?.user?.email) || !roles.length) throw new Error("Only the Pellux AI admin can create a cloud backend.");
    const existing = await readSecrets(db, data.projectId);
    if (existing.ref) return { ok: true, already: true };
    const { token, org } = await mgmt();
    const res = await fetch(`${API}/projects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: `pellux-${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30)}-${project.id.slice(0, 6)}`,
        organization_slug: org,
        db_pass: password(),
        region_selection: { type: "smartGroup", code: data.region ?? "emea" },
      }),
    });
    if (!res.ok) {
      console.error("cloud backend create failed", res.status);
      throw new Error(res.status === 402 || res.status === 403 ? "Backend limit reached on the Pellux Cloud account." : "Could not start the backend. Try again shortly.");
    }
    const out = await res.json();
    await saveSecret(db, data.projectId, N.ref, String(out.ref ?? out.id));
    return { ok: true, already: false };
  });
