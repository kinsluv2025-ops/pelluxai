// Runs due app scheduled jobs. Called from the shared per-minute cron route.
// SQL jobs run inside the app's own isolated database role; HTTP jobs may only call public https URLs.
export function nextRun(from: Date, everyMinutes: number) {
  return new Date(from.getTime() + everyMinutes * 60_000);
}

export function safeJobUrl(raw: string) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return null;
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/i.test(u.hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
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
        const u = safeJobUrl(job.target);
        if (!u) { status = "error"; output = "Only public https addresses are allowed"; }
        else {
          const res = await fetch(u, { method: "POST", headers: { "user-agent": "PelluxAI-Cron/1", "x-pellux-job": job.id }, signal: AbortSignal.timeout(15_000) });
          status = res.ok ? "ok" : "error";
          output = `HTTP ${res.status}`;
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
