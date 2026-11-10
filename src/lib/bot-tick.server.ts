// One market-making step for a single project account. Shared by the bot-tick route and the cron runner.
type Scope = { project_id: string; account_id: string };
type Lb = typeof import("@/lib/lbank.server");

export function decimalsFor(price: number, configured?: string) {
  const n = parseInt(configured ?? "", 10);
  if (Number.isFinite(n) && n > 0) return Math.min(12, n);
  // Keep ~4 significant digits for tiny prices like 0.0000015.
  const mag = Math.floor(Math.log10(price));
  return Math.max(2, Math.min(12, 3 - mag));
}

export function orderQty(cfg: any, rand = Math.random) {
  const fixed = parseFloat(cfg.qty || cfg.order_size || "");
  if (fixed > 0) return fixed;
  const min = parseFloat(cfg.min_order || "");
  const max = parseFloat(cfg.max_order || "");
  if (min > 0 && max >= min) return Math.round(min + (max - min) * rand());
  if (min > 0) return min;
  if (max > 0) return max;
  return 0;
}

export function quotePrices(price: number, cfg: any) {
  // Target spread stays inside the admin's min/max spread (all in percent), then a hard safety range.
  let pct = parseFloat(cfg.spread_pct || "0.2");
  if (!Number.isFinite(pct)) pct = 0.2;
  const minPct = parseFloat(cfg.min_spread_pct || "");
  const maxPct = parseFloat(cfg.max_spread_pct || "");
  if (minPct > 0) pct = Math.max(pct, minPct);
  if (maxPct > 0) pct = Math.min(pct, maxPct);
  const spread = Math.min(Math.max(pct / 100, 0.0005), 0.05);
  const dp = decimalsFor(price, cfg.price_decimals);
  const lo = parseFloat(cfg.min_price || "");
  const hi = parseFloat(cfg.max_price || "");
  const clamp = (p: number) => {
    let v = p;
    if (lo > 0) v = Math.max(v, lo);
    if (hi > 0) v = Math.min(v, hi);
    return v;
  };
  return {
    dp,
    buy: clamp(price * (1 - spread)).toFixed(dp),
    sell: clamp(price * (1 + spread)).toFixed(dp),
  };
}

export async function runTick(db: any, lb: Lb, scope: Scope, cfg: any, dryRun: boolean) {
  if (cfg.is_running !== "true") return { results: [{ skipped: "bot_not_running" }] };
  if (cfg.live_trading_enabled === "false") return { results: [{ skipped: "live_trading_disabled" }] };
  if (!(cfg.lbank_api_key && cfg.lbank_secret_key)) return { results: [{ skipped: "missing_api_keys" }] };
  // Only one real trading step per account per minute, no matter how many callers fire at once.
  if (!dryRun) {
    const { data: claimed, error } = await db.rpc("claim_bot_tick", {
      _project_id: scope.project_id, _account_id: scope.account_id, _window_seconds: 50,
    });
    if (error || claimed !== true) return { results: [{ skipped: "already_ran_this_minute" }] };
  }
  const symbol = (cfg.symbol || "ghd_usdt").toLowerCase();
  const price = await lb.lbankPrice(symbol);
  const qty = orderQty(cfg);
  if (!price || !(qty > 0)) {
    const results = [{ skipped: !price ? "no_price" : "no_qty", symbol }];
    await db.from("project_fn_stats").insert({ ...scope, kind: "tick", data: { symbol, price, results } });
    return { results };
  }
  const q = quotePrices(price, cfg);
  const results: any[] = [];
  for (const o of [{ type: "buy", price: q.buy }, { type: "sell", price: q.sell }]) {
    let r: any = { dryRun: true };
    if (!dryRun) {
      try {
        r = await lb.lbankSignedPost("/v2/supplement/create_order.do", cfg.lbank_api_key, cfg.lbank_secret_key, {
          symbol, type: o.type, price: o.price, amount: String(qty),
        }, lb.proxyFromConfig(cfg));
      } catch (e: any) {
        r = { result: false, msg: String(e?.message ?? "network error").slice(0, 200) };
      }
    }
    results.push({
      ...o, amount: qty, dryRun,
      ok: dryRun || r?.result === true || r?.result === "true",
      code: r?.error_code ?? null,
      msg: r?.result === true || r?.result === "true" ? null : String(r?.msg ?? r?.message ?? "").slice(0, 200) || null,
    });
  }
  if (!dryRun) await db.from("project_fn_stats").insert({ ...scope, kind: "tick", data: { symbol, price, results } });
  return { symbol, price, results };
}
