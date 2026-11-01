import { createFileRoute } from "@tanstack/react-router";

// 24/7 cloud runner: ticks every running project bot. Called by pg_cron with a
// server-only token stored in a service-role-only table (never exposed to browsers).
export const Route = createFileRoute("/api/public/bot-runner")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: tok } = await db.from("bot_runner_token").select("token").eq("id", 1).maybeSingle();
        if (!tok?.token || tok.token.length !== token.length || tok.token !== token) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        const lb = await import("@/lib/lbank.server");
        const { data: running } = await db.from("project_fn_config").select("project_id, account_id").eq("config_key", "is_running").eq("config_value", "true").limit(200);
        const summary = { ran: 0, skipped: 0, failed: 0 };
        for (const scope of running ?? []) {
          try {
            const { data } = await db.from("project_fn_config").select("config_key, config_value").match(scope);
            const cfg: any = {};
            (data ?? []).forEach((r: any) => (cfg[r.config_key] = r.config_value));
            if (!cfg.lbank_api_key || !cfg.lbank_secret_key) { summary.skipped++; continue; }
            const symbol = (cfg.symbol || "btc_usdt").toLowerCase();
            const price = await lb.lbankPrice(symbol);
            const qty = parseFloat(cfg.qty || cfg.order_size || "0");
            if (!price || !(qty > 0)) { summary.skipped++; continue; }
            const spread = Math.min(Math.max(parseFloat(cfg.spread_pct || "0.2") / 100, 0.0005), 0.05);
            const dp = Math.max(0, Math.min(10, parseInt(cfg.price_decimals || "6", 10) || 6));
            const results = [];
            for (const o of [
              { type: "buy", price: (price * (1 - spread)).toFixed(dp) },
              { type: "sell", price: (price * (1 + spread)).toFixed(dp) },
            ]) {
              const r = await lb.lbankSignedPost("/v2/supplement/create_order.do", cfg.lbank_api_key, cfg.lbank_secret_key, {
                symbol, type: o.type, price: o.price, amount: String(qty),
              }, lb.proxyFromConfig(cfg));
              results.push({ ...o, amount: qty, ok: r?.result === true || r?.result === "true", code: (r as any)?.error_code ?? null });
            }
            await db.from("project_fn_stats").insert({ ...scope, kind: "tick", data: { symbol, price, results, source: "cloud" } });
            await db.from("project_fn_config").upsert(
              { ...scope, config_key: "last_cloud_tick", config_value: new Date().toISOString(), updated_at: new Date().toISOString() },
              { onConflict: "project_id,account_id,config_key" },
            );
            summary.ran++;
          } catch (e) {
            summary.failed++;
            console.error("[bot-runner]", e instanceof Error ? e.name : "error");
          }
        }
        await db.from("bot_runner_token").update({ last_run_at: new Date().toISOString(), last_summary: summary }).eq("id", 1);
        return Response.json({ ok: true, ...summary });
      },
    },
  },
});
