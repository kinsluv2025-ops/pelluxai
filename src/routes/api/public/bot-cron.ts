import { createFileRoute } from "@tanstack/react-router";

// Background runner: once a minute, runs one trading step for every project bot that is switched on.
// Called by the database scheduler; the caller must send the private runner key stored in bot_cron_key.
export const Route = createFileRoute("/api/public/bot-cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = request.headers.get("x-cron-key") ?? "";
        if (key.length < 32) return Response.json({ error: "unauthorized" }, { status: 401 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data: k } = await (db as any).from("bot_cron_key").select("token").eq("id", 1).maybeSingle();
        if (!k?.token || k.token !== key) return Response.json({ error: "unauthorized" }, { status: 401 });

        const lb = await import("@/lib/lbank.server");
        const { runTick, runStoppedCleanup } = await import("@/lib/bot-tick.server");
        const { data: running } = await (db as any)
          .from("project_fn_config").select("project_id, account_id")
          .eq("config_key", "is_running").eq("config_value", "true");
        const summary: any[] = [];
        for (const scope of (running ?? []).slice(0, 50)) {
          try {
            const { data } = await (db as any).from("project_fn_config").select("config_key, config_value").match(scope);
            const cfg: Record<string, string> = {};
            (data ?? []).forEach((r: any) => (cfg[r.config_key] = r.config_value));
            const t: any = await runTick(db, lb, scope, cfg, false);
            await (db as any).from("project_fn_config").upsert(
              { ...scope, config_key: "last_cloud_tick", config_value: new Date().toISOString(), updated_at: new Date().toISOString() },
              { onConflict: "project_id,account_id,config_key" },
            );
            summary.push({ project: scope.project_id, ok: t.results?.every((r: any) => r.ok) ?? false });
          } catch (e) {
            console.error("[bot-cron]", e instanceof Error ? e.name : "error");
            summary.push({ project: scope.project_id, ok: false });
          }
        }
        // Bots that were switched off may still have their own orders open on LBank: cancel those too.
        const { data: pending } = await (db as any)
          .from("project_fn_config").select("project_id, account_id")
          .eq("config_key", "open_orders").neq("config_value", "[]").limit(50);
        let cleaned = 0;
        for (const scope of pending ?? []) {
          try {
            const { data } = await (db as any).from("project_fn_config").select("config_key, config_value").match(scope);
            const cfg: Record<string, string> = {};
            (data ?? []).forEach((r: any) => (cfg[r.config_key] = r.config_value));
            const r: any = await runStoppedCleanup(db, lb, scope, cfg);
            if (r.cleanup) cleaned++;
          } catch (e) {
            console.error("[bot-cron] cleanup", e instanceof Error ? e.name : "error");
          }
        }
        let jobs = 0;
        try { jobs = await (await import("@/lib/app-cron.server")).runDueAppJobs(db); } catch { console.error("[app-cron] failed"); }
        let alertEmails = 0;
        try { alertEmails = await (await import("@/lib/notify.server")).sendPendingNotificationEmails(); } catch { console.error("[notify-cron] failed"); }
        let videos = 0;
        try { videos = await (await import('@/lib/video-jobs.server')).refreshPendingVideos(db); } catch { console.error('[video-cron] failed'); }
        return Response.json({ ran: summary.length, summary, cleaned, jobs, alertEmails, videos });
      },
    },
  },
});
