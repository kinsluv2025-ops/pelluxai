// Runs due app scheduled jobs. Called from the shared per-minute cron route.
// SQL jobs run inside the app's own isolated database role; HTTP jobs health-check the app's own Pellux functions.
import { SITE_URL } from "@/lib/site";
export function nextRun(from: Date, everyMinutes: number) {
  return new Date(from.getTime() + everyMinutes * 60_000);
}

function publicIpv4(address: string): boolean {
  const parts = address.split(".").map(Number);
  if (parts.length !== 4 || parts.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return false;
  const [a = 0, b = 0] = parts;
  return a > 0 && a < 224 && ![10, 127].includes(a)
    && !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254)
    && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && b === 168) && !(a === 198 && [18, 19].includes(b));
}

export function safeJobUrl(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const host = u.hostname.toLowerCase();
    if (host.startsWith("[") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host) && !publicIpv4(host)) return null;
    return u;
  } catch {
    return null;
  }
}

/** An HTTP job may only call its own project's functions on Pellux, never a host the job creator picks. */
export function ownJobUrl(raw: string, projectId: string) {
  const u = safeJobUrl(raw);
  if (!u || !/^[0-9a-f-]{36}$/i.test(projectId)) return null;
  const site = new URL(SITE_URL).hostname;
  if (u.hostname.toLowerCase() !== site && u.hostname.toLowerCase() !== `www.${site}`) return null;
  const prefix = `/api/public/project-fn/${projectId.toLowerCase()}/`;
  const path = u.pathname.toLowerCase();
  if (!path.startsWith(prefix)) return null;
  return /^[a-z0-9-]+$/.test(path.slice(prefix.length)) ? u : null;
}

async function dnsAddresses(host: string, type: "A" | "AAAA"): Promise<string[] | null> {
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j: any = await r.json();
    if (j.Status !== 0) return j.Status === 3 ? [] : null;
    const want = type === "A" ? 1 : 28;
    return (j.Answer ?? []).filter((a: any) => a.type === want).map((a: any) => String(a.data));
  } catch { return null; }
}

/** Resolves the job host right before each run and accepts it only when every address is public. */
export async function publicJobUrl(raw: string): Promise<URL | null> {
  const u = safeJobUrl(raw);
  if (!u) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return u;
  const [v4, v6] = await Promise.all([dnsAddresses(u.hostname, "A"), dnsAddresses(u.hostname, "AAAA")]);
  if (v4 === null || v6 === null) return null;
  if (!v4.length && !v6.length) return null;
  const ok = v4.every(publicIpv4) && v6.every((a) => /^[23][0-9a-f]{3}:/i.test(a));
  return ok ? u : null;
}

export async function runDueAppJobs(db: any, limit = 20) {
  const now = new Date();
  const { data: jobs } = await db.from("app_cron_jobs").select("*").eq("active", true).lte("next_run_at", now.toISOString()).order("next_run_at").limit(limit);
  let ran = 0;
  for (const job of jobs ?? []) {
    // Claim first so overlapping cron calls skip this job.
    const { data: claimed } = await db.from("app_cron_jobs").update({ next_run_at: nextRun(now, job.every_minutes).toISOString() }).eq("id", job.id).eq("next_run_at", job.next_run_at).select("id");
    if (!claimed?.length) continue;
    let status = "ok";
    let output = "";
    try {
      if (job.kind === "sql") {
        const { data, error } = await db.rpc("appdb_exec", { _project_id: job.project_id, _sql: job.target, _params: [] });
        if (error) { status = "error"; output = String(error.message ?? "failed"); }
        else output = `${data?.rowCount ?? 0} rows`;
      } else {
        // Checked again at run time, so a job saved before this rule cannot call another host.
        const u = ownJobUrl(job.target, job.project_id) ? await publicJobUrl(job.target) : null;
        if (!u) { status = "error"; output = "Only this app's own Pellux function addresses are allowed"; }
        else {
          const res = await fetch(u, {
            method: "POST",
            headers: { "user-agent": "PelluxAI-Cron/1", "x-pellux-job": job.id, "content-type": "application/json" },
            body: JSON.stringify({ health: true }),
            redirect: "manual",
            signal: AbortSignal.timeout(15_000),
          });
          // Redirects are never followed, so a public address cannot bounce the job to a private one.
          const redirected = res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400);
          status = res.ok ? "ok" : "error";
          output = redirected ? `HTTP ${res.status || 302} (redirects are not followed)` : `HTTP ${res.status}`;
        }
      }
    } catch (e) {
      status = "error";
      output = e instanceof Error ? e.message : "failed";
    }
    await db.from("app_cron_jobs").update({ last_run_at: new Date().toISOString(), last_status: status, last_output: output.slice(0, 500) }).eq("id", job.id);
    ran++;
  }
  return ran;
}
