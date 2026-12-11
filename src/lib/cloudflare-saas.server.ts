/**
 * Cloudflare for SaaS (Custom Hostnames) on the Pellux AI zone.
 * The API token lives only in service-role-only provider_credentials
 * (kind `cloudflare_saas`, base_url = zone id) and never leaves the server.
 * Customer hostnames are created only after the zone's fallback origin is active.
 */
import { companionHost } from "./domain-canonical";

const CF_API = "https://api.cloudflare.com/client/v4";
export const CLOUDFLARE_KIND = "cloudflare_saas";

type CfConfig = { token: string; zoneId: string };
export type CfResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export type HostnameStatus = {
  hostname: string;
  status: string;
  sslStatus: string;
  records: Array<{ type: string; name: string; value: string }>;
  errors: string[];
};

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function cloudflareConfig(): Promise<CfConfig | null> {
  const { data } = await (await db()).from("provider_credentials").select("api_key, base_url").eq("kind", CLOUDFLARE_KIND).maybeSingle();
  if (!data?.api_key || !data.base_url) return null;
  return { token: data.api_key, zoneId: data.base_url };
}

const PERMISSION_HINT: Record<string, string> = {
  zone: "Zone → Zone → Read",
  hostnames: "Zone → SSL and Certificates → Edit",
};

export async function cfFetch<T>(cfg: CfConfig, path: string, init: RequestInit = {}, need: keyof typeof PERMISSION_HINT = "hostnames"): Promise<CfResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${CF_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return { ok: false, status: 0, message: "Cloudflare did not answer. Try again shortly." };
  }
  const body: any = await res.json().catch(() => null);
  if (res.ok && body?.success) return { ok: true, data: body.result as T };
  const detail = body?.errors?.map((e: any) => e?.message).filter(Boolean).join("; ") || `HTTP ${res.status}`;
  console.error(`Cloudflare ${path} failed [${res.status}]: ${detail}`);
  if (res.status === 403) return { ok: false, status: 403, message: `Cloudflare refused: ${detail}. The token likely needs "${PERMISSION_HINT[need]}" for this zone.` };
  return { ok: false, status: res.status, message: `Cloudflare error: ${detail}` };
}

export async function verifyZone(cfg: CfConfig): Promise<CfResult<{ name: string; status: string }>> {
  return cfFetch<{ name: string; status: string }>(cfg, `/zones/${encodeURIComponent(cfg.zoneId)}`, {}, "zone");
}

export async function fallbackOrigin(cfg: CfConfig): Promise<CfResult<{ origin: string; status: string; errors: string[] }>> {
  const r = await cfFetch<any>(cfg, `/zones/${encodeURIComponent(cfg.zoneId)}/custom_hostnames/fallback_origin`);
  if (!r.ok) return r;
  return { ok: true, data: { origin: String(r.data?.origin ?? ""), status: String(r.data?.status ?? "unknown"), errors: (r.data?.errors ?? []).map(String) } };
}

function toStatus(h: any): HostnameStatus {
  const records: HostnameStatus["records"] = [];
  const ov = h?.ownership_verification;
  if (ov?.name && ov?.value) records.push({ type: String(ov.type ?? "txt").toUpperCase(), name: ov.name, value: ov.value });
  for (const v of h?.ssl?.validation_records ?? []) {
    if (v?.txt_name && v?.txt_value) records.push({ type: "TXT", name: v.txt_name, value: v.txt_value });
  }
  const errors = [...(h?.verification_errors ?? []), ...(h?.ssl?.validation_errors ?? []).map((e: any) => e?.message)].filter(Boolean).map(String);
  return { hostname: h.hostname, status: String(h.status ?? "unknown"), sslStatus: String(h?.ssl?.status ?? "unknown"), records, errors };
}

async function findHostname(cfg: CfConfig, hostname: string): Promise<CfResult<any | null>> {
  const r = await cfFetch<any[]>(cfg, `/zones/${encodeURIComponent(cfg.zoneId)}/custom_hostnames?hostname=${encodeURIComponent(hostname)}`);
  if (!r.ok) return r;
  return { ok: true, data: (r.data ?? []).find((h) => h?.hostname === hostname) ?? null };
}

export const CUSTOM_DOMAIN_WORKER = "pellux-custom-domains";
export const CATCH_ALL_ROUTE = "*/*";
let catchAllRouteSeen = false;

/**
 * Keeps one catch-all Worker route on the zone so every active customer hostname
 * is served by the custom-domain Worker the moment its certificate is ready,
 * without a per-domain route. Best effort: failures are logged, never thrown.
 */
export async function ensureCatchAllWorkerRoute(cfg: CfConfig): Promise<boolean> {
  if (catchAllRouteSeen) return true;
  const path = `/zones/${encodeURIComponent(cfg.zoneId)}/workers/routes`;
  const list = await cfFetch<Array<{ pattern?: string }>>(cfg, path);
  if (!list.ok) return false;
  if ((list.data ?? []).some((r) => r?.pattern === CATCH_ALL_ROUTE)) {
    catchAllRouteSeen = true;
    return true;
  }
  const created = await cfFetch<unknown>(cfg, path, { method: "POST", body: JSON.stringify({ pattern: CATCH_ALL_ROUTE, script: CUSTOM_DOMAIN_WORKER }) });
  catchAllRouteSeen = created.ok;
  return created.ok;
}

/**
 * Creates the hostname on Cloudflare if missing (idempotent: looks it up first)
 * and returns its live status. Refuses to create while the fallback origin is not active.
 */
export async function ensureCustomHostname(hostname: string): Promise<{ configured: false } | { configured: true; result: CfResult<HostnameStatus> }> {
  const cfg = await cloudflareConfig();
  if (!cfg) return { configured: false };
  await ensureCatchAllWorkerRoute(cfg).catch(() => false);
  const existing = await findHostname(cfg, hostname);
  if (!existing.ok) return { configured: true, result: existing };
  if (existing.data) return { configured: true, result: { ok: true, data: toStatus(existing.data) } };
  const origin = await fallbackOrigin(cfg);
  if (!origin.ok) return { configured: true, result: origin };
  if (origin.data.status !== "active") {
    return { configured: true, result: { ok: false, status: 409, message: "Custom domains are not ready yet: the Cloudflare fallback origin is not active." } };
  }
  const created = await cfFetch<any>(cfg, `/zones/${encodeURIComponent(cfg.zoneId)}/custom_hostnames`, {
    method: "POST",
    body: JSON.stringify({ hostname, ssl: { method: "txt", type: "dv", settings: { min_tls_version: "1.2" } } }),
  });
  if (!created.ok) return { configured: true, result: created };
  return { configured: true, result: { ok: true, data: toStatus(created.data) } };
}

/**
 * Creates the saved hostname and, for a root domain, its `www` companion, so a
 * certificate exists for both names. The companion's outcome is reported instead
 * of being swallowed: a missing certificate is the one thing the owner can fix.
 */
export async function ensureCustomHostnamePair(hostname: string): Promise<
  { configured: false } | { configured: true; result: CfResult<HostnameStatus>; companion: { hostname: string; message: string | null } | null }
> {
  const primary = await ensureCustomHostname(hostname);
  const companion = companionHost(hostname);
  if (!primary.configured) return primary;
  if (!companion) return { ...primary, companion: null };
  let message: string | null = null;
  try {
    const r = await ensureCustomHostname(companion);
    if (!r.configured) message = "Cloudflare hosting is not configured.";
    else if (!r.result.ok) message = r.result.message;
  } catch (e) {
    message = e instanceof Error ? e.message : "Could not create the companion hostname.";
  }
  return { ...primary, companion: { hostname: companion, message } };
}

/** Read-only status lookup; never creates anything. */
export async function customHostnameStatus(hostname: string): Promise<HostnameStatus | null> {
  const cfg = await cloudflareConfig();
  if (!cfg) return null;
  const r = await findHostname(cfg, hostname);
  return r.ok && r.data ? toStatus(r.data) : null;
}
