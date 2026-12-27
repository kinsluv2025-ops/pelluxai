// One market-making step for a single project account. Shared by the bot-tick route and the cron runner.
type Scope = { project_id: string; account_id: string };
type Lb = typeof import("@/lib/lbank.server");
type Cfg = Record<string, string | undefined>;

/** An order this bot placed and has not yet seen closed: id, pair, side, price and when it was placed. */
export type Tracked = { id: string; s: string; t: string; p: string; at: number };
type Side = "buy" | "sell";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_TRACKED = 300;
/** Settings the runner itself keeps; the Admin page can neither read nor overwrite them. */
export const RUNNER_KEYS = new Set(["open_orders", "follow_coin_baseline_price", "follow_coin_baseline_ts", "active_trade_state"]);
/** Everything the runner writes: the Admin page may read the status values but can never save any of these. */
export const CLIENT_LOCKED_KEYS = new Set([...RUNNER_KEYS, "last_signal", "last_signal_meta", "last_trade_at", "last_cloud_tick", "auto_min_price", "auto_max_price", "active_trade_last"]);
/** Cancelling stops once a run has spent this long, so a slow connection cannot stretch a run into the next minute. */
const CLEANUP_BUDGET_MS = 20_000;

/** Owner-selected defaults for Ghdtrade one only; never overwrite an account's saved controls. */
export async function initializeTradingRange(db: any, scope: Scope, cfg: Cfg): Promise<Cfg> {
  if (scope.project_id !== "251ad423-3c6b-4c0d-9bb1-20a19ad38453") return cfg;
  const defaults = { auto_price_range: "true", auto_price_band_pct: "2" };
  const rows = Object.entries(defaults)
    .filter(([key]) => cfg[key] === undefined)
    .map(([config_key, config_value]) => ({ ...scope, config_key, config_value, updated_at: new Date().toISOString() }));
  if (!rows.length) return cfg;
  const { error } = await db.from("project_fn_config").upsert(rows, {
    onConflict: "project_id,account_id,config_key", ignoreDuplicates: true,
  });
  if (error) throw error;
  // Read back the winner if an owner saved a different value during initialization.
  const { data, error: readError } = await db.from("project_fn_config")
    .select("config_key, config_value").match(scope);
  if (readError) throw readError;
  return Object.fromEntries((data ?? []).map((row: any) => [row.config_key, row.config_value]));
}

export function decimalsFor(price: number, configured?: string) {
  const n = parseInt(configured ?? "", 10);
  if (Number.isFinite(n) && n > 0) return Math.min(12, n);
  // Keep ~4 significant digits for tiny prices like 0.0000015.
  const mag = Math.floor(Math.log10(price));
  return Math.max(2, Math.min(12, 3 - mag));
}

export function orderQty(cfg: any, rand = Math.random) {
  if (cfg.random_size_enabled === "true") {
    const min = Number(cfg.order_min_qty), max = Number(cfg.order_max_qty);
    if (Number.isSafeInteger(min) && Number.isSafeInteger(max) && min >= 1 && max >= min) return Math.round(min + (max - min) * rand());
    return 0; // Invalid enabled ranges fail closed, never fall back to a bigger fixed order.
  }
  const fixed = parseFloat(cfg.qty || cfg.order_size || "");
  if (fixed > 0) return fixed;
  const min = parseFloat(cfg.min_order || "");
  const max = parseFloat(cfg.max_order || "");
  if (min > 0 && max >= min) return Math.round(min + (max - min) * rand());
  if (min > 0) return min;
  if (max > 0) return max;
  return 0;
}

/** The owner's fixed spread in percent, kept inside their own minimum/maximum spread. */
function fixedSpreadPct(cfg: Cfg) {
  let pct = parseFloat(cfg["spread_pct"] || "0.2");
  if (!Number.isFinite(pct)) pct = 0.2;
  const minPct = parseFloat(cfg["min_spread_pct"] || "");
  const maxPct = parseFloat(cfg["max_spread_pct"] || "");
  if (minPct > 0) pct = Math.max(pct, minPct);
  if (maxPct > 0) pct = Math.min(pct, maxPct);
  return pct;
}

/** The furthest an order can sit from the market price with the saved spread settings, in percent (0.05–5). */
export function widestSpreadPct(cfg: Cfg) {
  const varied = cfg["random_spread_enabled"] === "true" && !validateOrderRanges(cfg);
  return Math.min(Math.max(varied ? Number(cfg["order_max_spread_pct"]) : fixedSpreadPct(cfg), 0.05), 5);
}

/**
 * Safe price range. With "Auto-follow Market Price" on it is the live price ± the band percent the owner
 * typed, widened when needed to hold their own spread: the range moves with the price the orders are
 * measured from, so a narrower band could only pin every order to one price. Otherwise it is the
 * Minimum/Maximum Safe Price the owner typed (0 = no limit on that side).
 */
export function priceRange(price: number, cfg: Cfg) {
  if (cfg["auto_price_range"] === "true") {
    const typed = Math.max(0.05, Math.min(90, parseFloat(cfg["auto_price_band_pct"] || "25") || 25));
    const band = Math.max(typed, widestSpreadPct(cfg));
    return { lo: price * (1 - band / 100), hi: price * (1 + band / 100), auto: true };
  }
  const lo = parseFloat(cfg["min_price"] || "");
  const hi = parseFloat(cfg["max_price"] || "");
  return { lo: lo > 0 ? lo : 0, hi: hi > 0 ? hi : 0, auto: false };
}

export function quotePrices(price: number, cfg: any, rand = Math.random) {
  // Target spread stays inside the admin's min/max spread (all in percent), then a hard safety range.
  const pct = fixedSpreadPct(cfg);
  const sampleSpread = () => {
    let selected = pct;
    if (cfg.random_spread_enabled === "true") {
      if (validateOrderRanges(cfg)) throw new Error("Invalid order ranges");
      const low = Number(cfg.order_min_spread_pct), high = Number(cfg.order_max_spread_pct);
      selected = low + (high - low) * rand();
    }
    return Math.min(Math.max(selected / 100, 0.0005), 0.05);
  };
  const dp = decimalsFor(price, cfg.price_decimals);
  const { lo, hi } = priceRange(price, cfg);
  const clamp = (p: number) => {
    let v = p;
    if (lo > 0) v = Math.max(v, lo);
    if (hi > 0) v = Math.min(v, hi);
    return v;
  };
  return {
    dp,
    buy: clamp(price * (1 - sampleSpread())).toFixed(dp),
    sell: clamp(price * (1 + sampleSpread())).toFixed(dp),
  };
}

export const ORDER_RANGE_KEYS = new Set(["random_spread_enabled", "random_size_enabled", "order_min_spread_pct", "order_max_spread_pct", "order_min_qty", "order_max_qty"]);

/** Validate the complete next settings before a single atomic save. */
export function validateOrderRanges(cfg: Cfg): string | null {
  for (const key of ["random_spread_enabled", "random_size_enabled"]) {
    if (cfg[key] !== undefined && cfg[key] !== "true" && cfg[key] !== "false") return "Range switches must be true or false.";
  }
  if (cfg["random_spread_enabled"] === "true") {
    const low = Number(cfg["order_min_spread_pct"]), high = Number(cfg["order_max_spread_pct"]);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low < 0.05 || high > 5 || low > high) return "Spread must be 0.05–5%, with minimum no greater than maximum.";
  }
  if (cfg["random_size_enabled"] === "true") {
    const low = Number(cfg["order_min_qty"]), high = Number(cfg["order_max_qty"]);
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || low < 1 || low > high) return "Order size must use positive whole GHD amounts, with minimum no greater than maximum.";
  }
  return null;
}

export const ACTIVE_TRADE_KEYS = new Set(["active_trade_enabled", "active_trade_max_usdt", "active_trade_daily_usdt", "active_trade_every_sec", "active_trade_every_min", "active_trade_max_distance_pct"]);
/** Old saved settings retain their duration until the owner explicitly saves seconds. */
export const activeTradeSeconds = (cfg: Cfg): number => cfg["active_trade_every_sec"] !== undefined ? Number(cfg["active_trade_every_sec"]) : Number(cfg["active_trade_every_min"]) * 60;

export function validateActiveTradeSubmission(cfg: Cfg): string | null {
  const required = ["active_trade_enabled", "active_trade_max_usdt", "active_trade_daily_usdt", "active_trade_max_distance_pct"];
  if (Object.keys(cfg).some(k => !ACTIVE_TRADE_KEYS.has(k)) || required.some(k => cfg[k] === undefined) || (cfg["active_trade_every_sec"] === undefined) === (cfg["active_trade_every_min"] === undefined)) return "Send only the complete active trade settings, with one interval unit.";
  return validateActiveTrade(cfg);
}
/** Smallest trade worth sending; LBank refuses dust orders anyway. */
const ACTIVE_MIN_USDT = 1;

/** Validate the complete active-trade settings before a single atomic save. Off needs no limits. */
export function validateActiveTrade(cfg: Cfg): string | null {
  const on = cfg["active_trade_enabled"];
  if (on !== undefined && on !== "true" && on !== "false") return "The active trade switch must be true or false.";
  if (on !== "true") return null;
  const per = Number(cfg["active_trade_max_usdt"]), daily = Number(cfg["active_trade_daily_usdt"]);
  const every = activeTradeSeconds(cfg), far = Number(cfg["active_trade_max_distance_pct"]);
  if (!Number.isFinite(per) || per < ACTIVE_MIN_USDT || per > 1000) return "Maximum per trade must be 1–1000 USDT.";
  if (!Number.isFinite(daily) || daily < per) return "Daily limit must be a finite amount at least as large as the per-trade maximum.";
  if (!Number.isSafeInteger(every) || every < 1 || every > 86400 || (cfg["active_trade_every_sec"] === undefined && !Number.isSafeInteger(Number(cfg["active_trade_every_min"])))) return "Seconds between trades must be a whole number from 1 to 86400.";
  if (!Number.isFinite(far) || far < 0.05 || far > 5) return "Maximum distance from the market price must be 0.05–5%.";
  return null;
}

export type ActiveState = { day: string; spent: number; last_at: number; last_side: Side | "" };
const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

/** What the runner remembers about active trades; the amount spent starts again each UTC day. */
export function parseActiveState(raw: string | undefined, now: number): ActiveState {
  const day = utcDay(now);
  try {
    const v = JSON.parse(raw || "{}");
    const last_at = Number.isFinite(v?.last_at) && v.last_at > 0 ? v.last_at : 0;
    const last_side: Side | "" = v?.last_side === "buy" || v?.last_side === "sell" ? v.last_side : "";
    const spent = v?.day === day && Number.isFinite(v?.spent) && v.spent > 0 ? v.spent : 0;
    return { day, spent, last_at, last_side };
  } catch {
    return { day, spent: 0, last_at: 0, last_side: "" };
  }
}

/**
 * Decides one active trade against the nearest order in the book, or why there is none to make.
 * It only ever takes the single nearest price level, and never when this account has an order of its
 * own there (hand-placed ones included), so the bot cannot trade with itself.
 */
export function planActiveTrade(o: { side: Side; price: number; depth: { asks: [string, string][]; bids: [string, string][] }; own: { buy: number[]; sell: number[] }; cfg: Cfg; spent: number }):
  { skipped: string } | { side: Side; price: string; amount: number; notional: number } {
  const level = o.side === "buy" ? o.depth.asks[0] : o.depth.bids[0];
  if (!level) return { skipped: "no_orders_to_trade_against" };
  const p = Number(level[0]), q = Number(level[1]);
  if (!(p > 0) || !(q > 0) || !(o.price > 0)) return { skipped: "order_book_unavailable" };
  const mine = o.side === "buy" ? o.own.sell.some((x) => x <= p * (1 + 1e-9)) : o.own.buy.some((x) => x >= p * (1 - 1e-9));
  if (mine) return { skipped: "nearest_order_is_your_own" };
  // A hair of slack so an order exactly at the limit is not lost to rounding.
  if (Math.abs(p - o.price) / o.price * 100 > Number(o.cfg["active_trade_max_distance_pct"]) + 1e-9) return { skipped: "nearest_order_too_far" };
  const safe = priceRange(o.price, o.cfg);
  if ((safe.lo > 0 && p < safe.lo) || (safe.hi > 0 && p > safe.hi)) return { skipped: "price_outside_safe_range" };
  const budget = Math.min(Number(o.cfg["active_trade_max_usdt"]), Number(o.cfg["active_trade_daily_usdt"]) - o.spent);
  if (!(budget >= ACTIVE_MIN_USDT)) return { skipped: "daily_limit_reached" };
  const amount = Math.floor(Math.min(q, budget / p));
  const notional = amount * p;
  if (!(amount >= 1) || notional < ACTIVE_MIN_USDT) return { skipped: "nearest_order_too_small" };
  return { side: o.side, price: level[0], amount, notional };
}

/**
 * Volume + moving-average signal from one-minute candles [time, open, high, low, close, volume]:
 * a volume spike above the long average means buy only, below it sell only, otherwise both sides.
 */
export function signalFromKlines(rows: number[][] | null, cfg: Cfg): { signal: Side | "none"; meta: Record<string, unknown> } {
  const volMult = parseFloat(cfg["signal_vol_mult"] || "2") || 2;
  const shortLen = Math.max(2, parseInt(cfg["signal_ma_short"] || "20", 10) || 20);
  const longLen = Math.max(2, parseInt(cfg["signal_ma_long"] || "50", 10) || 50);
  if (!rows) return { signal: "none", meta: { error: "Price history unavailable" } };
  if (rows.length < longLen + 1) return { signal: "none", meta: { reason: `Only ${rows.length} minutes of price history` } };
  const closes = rows.map((r) => r[4] || 0);
  const vols = rows.map((r) => r[5] || 0);
  const price = closes[closes.length - 1] ?? 0;
  const ma = closes.slice(-longLen).reduce((a, b) => a + b, 0) / longLen;
  const currentVol = vols[vols.length - 1] ?? 0;
  const avgVol = vols.slice(-shortLen).reduce((a, b) => a + b, 0) / shortLen;
  let signal: Side | "none" = "none";
  if (avgVol > 0 && currentVol > avgVol * volMult && price > ma) signal = "buy";
  else if (avgVol > 0 && currentVol > avgVol * volMult && price < ma) signal = "sell";
  return { signal, meta: { price, ma, currentVol, avgVol } };
}

export function signalCandles(cfg: Cfg) {
  return Math.max((Math.max(2, parseInt(cfg["signal_ma_long"] || "50", 10) || 50)) + 2, 60);
}

/**
 * Follow Coin: compares the reference coin with the price remembered at the start of the window.
 * Up → buys only, down → sells only, a move smaller than the flat threshold → both sides.
 */
export function followDirection(refNow: number, cfg: Cfg, now: number) {
  const winSec = Math.max(5, parseInt(cfg["follow_coin_window_sec"] || "30", 10) || 30);
  const flat = Math.max(0, parseFloat(cfg["follow_coin_flat_pct"] || "0.0005") || 0.0005);
  const basePrice = parseFloat(cfg["follow_coin_baseline_price"] || "0");
  const baseTs = parseInt(cfg["follow_coin_baseline_ts"] || "0", 10) || 0;
  const hasBase = basePrice > 0 && baseTs > 0;
  // A remembered price older than ten windows (bot was stopped) says nothing about the current move.
  const stale = hasBase && now - baseTs > Math.max(10 * winSec * 1000, 10 * MINUTE);
  const change = hasBase && !stale ? (refNow - basePrice) / basePrice : 0;
  let direction: "up" | "down" | "flat" = "flat";
  if (Math.abs(change) >= flat && change !== 0) direction = change > 0 ? "up" : "down";
  const refresh = !hasBase || stale || (now - baseTs) / 1000 >= winSec;
  return { direction, change, refresh };
}

export function allowedSides(signal: Side | "none", direction: "up" | "down" | "flat") {
  let buy = true;
  let sell = true;
  if (signal === "buy") sell = false;
  if (signal === "sell") buy = false;
  if (direction === "up") sell = false;
  if (direction === "down") buy = false;
  return { buy, sell };
}

export function parseTracked(raw: string | undefined): Tracked[] {
  try {
    const v = JSON.parse(raw || "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((o) => o && typeof o.id === "string" && o.id && typeof o.at === "number").slice(-MAX_TRACKED);
  } catch {
    return [];
  }
}

/** Minutes an unfilled order may stay open before the bot cancels it (1–60, default 5). */
export function maxOrderAgeMs(cfg: Cfg) {
  const m = parseFloat(cfg["order_max_age_min"] || "5");
  return Math.max(1, Math.min(60, Number.isFinite(m) ? m : 5)) * MINUTE;
}

const tradingOn = (cfg: Cfg) => cfg["is_running"] === "true" && cfg["live_trading_enabled"] !== "false";

/**
 * Checks the bot's own orders with LBank and cancels the ones past `maxAgeMs`. Only orders the bot
 * placed are ever touched, so orders the owner placed by hand stay as they are.
 */
export async function cleanupOrders(lb: Lb, cfg: Cfg, symbol: string, tracked: Tracked[], o: { now: number; maxAgeMs: number; limit: number }) {
  const out = { keep: [] as Tracked[], cancelled: 0, failed: 0, closed: 0 };
  if (!tracked.length) return out;
  const key = cfg["lbank_api_key"] ?? "";
  const secret = cfg["lbank_secret_key"] ?? "";
  let proxy: ReturnType<Lb["proxyFromConfig"]> = null;
  try { proxy = lb.proxyFromConfig(cfg); } catch { return { ...out, keep: tracked }; }
  const open = await lb.lbankOpenOrders(key, secret, symbol, proxy);
  let attempts = 0;
  const started = Date.now();
  for (const t of tracked) {
    const sameSymbol = (t.s || symbol) === symbol;
    const listed = !!open && sameSymbol && open.ids.has(t.id);
    // LBank no longer lists it: it was filled or already cancelled.
    if (open && open.complete && sameSymbol && !listed) { out.closed++; continue; }
    if (o.now - t.at < o.maxAgeMs || attempts >= o.limit || Date.now() - started > CLEANUP_BUDGET_MS) { out.keep.push(t); continue; }
    attempts++;
    if (await lb.lbankCancelOrder(key, secret, t.s || symbol, t.id, proxy)) { out.cancelled++; continue; }
    out.failed++;
    // Keep trying while LBank still lists it; give up on an unconfirmed one after a day.
    if (listed || o.now - t.at < DAY) out.keep.push(t);
  }
  return out;
}

async function saveCfg(db: any, scope: Scope, vals: Record<string, string>) {
  const at = new Date().toISOString();
  const rows = Object.entries(vals).map(([config_key, config_value]) => ({ ...scope, config_key, config_value, updated_at: at }));
  if (rows.length) await db.from("project_fn_config").upsert(rows, { onConflict: "project_id,account_id,config_key" });
}

/**
 * Saves this run's changes to the tracked orders on top of the list as it is stored now, not the copy
 * read at the start, so a run that overlaps another cannot drop the other's newly placed orders.
 */
async function saveTracked(db: any, scope: Scope, before: Tracked[], after: Tracked[], extra: Record<string, string> = {}) {
  let current = before;
  try {
    const { data } = await db.from("project_fn_config").select("config_value").match({ ...scope, config_key: "open_orders" }).maybeSingle();
    if (data && typeof data.config_value === "string") current = parseTracked(data.config_value);
  } catch { /* keep the copy from the start of the run */ }
  const kept = new Set(after.map((t) => t.id));
  const removed = new Set(before.filter((t) => !kept.has(t.id)).map((t) => t.id));
  const known = new Set(before.map((t) => t.id));
  const merged = [...current.filter((t) => !removed.has(t.id)), ...after.filter((t) => !known.has(t.id) && !current.some((c) => c.id === t.id))];
  await saveCfg(db, scope, { ...extra, open_orders: JSON.stringify(merged.slice(-MAX_TRACKED)) });
  return merged;
}

/** Reasons that belong to one side of the order book only, so the other side may still be tradable. */
const ACTIVE_SIDE_BLOCKS = new Set(["nearest_order_is_your_own", "nearest_order_too_far", "no_orders_to_trade_against", "nearest_order_too_small", "price_outside_safe_range"]);

/**
 * One optional active trade: an immediate-or-cancel order at the nearest price another trader is offering.
 * The spend is written down before the order is sent, so a run that dies half-way can never spend it twice.
 */
async function runActiveTrade(db: any, lb: Lb, scope: Scope, cfg: any, o: { symbol: string; price: number; sides: { buy: boolean; sell: boolean }; now: number; patch: Record<string, string> }) {
  if (cfg.active_trade_enabled !== "true") return null;
  const note = (r: Record<string, unknown>) => { o.patch["active_trade_last"] = JSON.stringify({ at: o.now, ...r }).slice(0, 480); return r; };
  if (validateActiveTrade(cfg)) return note({ skipped: "invalid_active_trade_settings" });
  let state = parseActiveState(cfg.active_trade_state, o.now);
  const remaining = () => Math.ceil((activeTradeSeconds(cfg) * 1000 - (o.now - state.last_at)) / 1000);
  if (remaining() > 0) return note({ skipped: "waiting_for_interval", remainingSeconds: remaining() });
  const want: Side = state.last_side === "buy" ? "sell" : "buy";
  const flip: Side = want === "buy" ? "sell" : "buy";
  const first: Side | null = o.sides[want] ? want : o.sides[flip] ? flip : null;
  if (!first) return note({ skipped: "signal_and_follow_coin_disagree" });
  let side: Side = first;
  // Failed reads never overwrite the spend state: another run may already have reserved a trade.
  const waited = (r: Record<string, unknown>) => note({ side, ...r });
  const depth = await lb.lbankDepth(o.symbol, 5);
  if (!depth) return waited({ skipped: "order_book_unavailable" });
  let own: { buy: number[]; sell: number[] } | null = null;
  try { own = await lb.lbankOpenOrderPrices(cfg.lbank_api_key, cfg.lbank_secret_key, o.symbol, lb.proxyFromConfig(cfg)); } catch { own = null; }
  if (!own) return waited({ skipped: "own_orders_unreadable" });
  // Spend and timing are taken from what is stored now, not the copy read when the run began.
  const fresh = await db.from("project_fn_config").select("config_value").match({ ...scope, config_key: "active_trade_state" }).maybeSingle();
  if (!fresh || fresh.error) return note({ side, skipped: "could_not_record_limit" });
  if (typeof fresh.data?.config_value === "string") state = parseActiveState(fresh.data.config_value, o.now);
  if (remaining() > 0) return note({ skipped: "waiting_for_interval", remainingSeconds: remaining() });
  let plan = planActiveTrade({ side, price: o.price, depth, own, cfg, spent: state.spent });
  // When the book itself blocks this side, the other side gets one look in the same check. Still one
  // order at most, and the same own-order, distance and limit rules decide it.
  const other: Side = first === "buy" ? "sell" : "buy";
  if ("skipped" in plan && ACTIVE_SIDE_BLOCKS.has(plan.skipped) && o.sides[other]) {
    const second = planActiveTrade({ side: other, price: o.price, depth, own, cfg, spent: state.spent });
    if ("skipped" in second) return note({ side: first, skipped: plan.skipped, other: { side: other, skipped: second.skipped } });
    side = other; plan = second;
  }
  if ("skipped" in plan) return waited(plan);
  const saved = await db.rpc("reserve_project_active_trade_seconds", {
    _project_id: scope.project_id, _account_id: scope.account_id, _notional: plan.notional,
    _daily_limit: Number(cfg.active_trade_daily_usdt), _every_sec: activeTradeSeconds(cfg), _now_ms: o.now, _side: side,
  });
  if (!saved || saved.error || saved.data !== true) return note({ side, skipped: "could_not_record_limit" });
  let r: any;
  try {
    r = await lb.lbankSignedPost("/v2/supplement/create_order.do", cfg.lbank_api_key, cfg.lbank_secret_key, {
      symbol: o.symbol, type: `${side}_ioc`, price: plan.price, amount: String(plan.amount),
    }, lb.proxyFromConfig(cfg));
  } catch (e: any) {
    r = { result: false, msg: String(e?.message ?? "network error").slice(0, 200) };
  }
  const ok = r?.result === true || r?.result === "true";
  const id = lb.lbankOrderId(r);
  return note({
    side, price: plan.price, amount: plan.amount, usdt: Number(plan.notional.toFixed(4)), ok, orderId: ok && id ? id : null,
    code: r?.error_code ?? null, msg: ok ? null : String(r?.msg ?? r?.message ?? "").slice(0, 200) || null,
  });
}

const claim = async (db: any, scope: Scope) => {
  const { data, error } = await db.rpc("claim_bot_tick", { _project_id: scope.project_id, _account_id: scope.account_id, _window_seconds: 50 });
  return !error && data === true;
};

export async function runTick(db: any, lb: Lb, scope: Scope, cfg: any, dryRun: boolean, now = Date.now()) {
  const skip = async (reason: string) => {
    const active = !dryRun && cfg.active_trade_enabled === "true" ? { at: now, skipped: reason } : null;
    if (active) await saveCfg(db, scope, { active_trade_last: JSON.stringify(active) });
    return { results: [{ skipped: reason }], ...(active ? { active } : {}) };
  };
  if (cfg.is_running !== "true") return skip("bot_not_running");
  if (cfg.live_trading_enabled === "false") return skip("live_trading_disabled");
  if (!(cfg.lbank_api_key && cfg.lbank_secret_key)) return skip("missing_api_keys");
  if (validateOrderRanges(cfg)) return skip("invalid_order_ranges");
  // Only one real trading step per account per minute, no matter how many callers fire at once.
  if (!dryRun && !(await claim(db, scope))) return { results: [{ skipped: "already_ran_this_minute" }] };

  const symbol = (cfg.symbol || "ghd_usdt").toLowerCase();
  const patch: Record<string, string> = {};
  const before = parseTracked(cfg.open_orders);
  let tracked = [...before];
  let cleanup: { cancelled: number; failed: number; closed: number } | null = null;
  if (!dryRun && cfg.auto_cancel_orders !== "false" && tracked.length) {
    const c = await cleanupOrders(lb, cfg, symbol, tracked, { now, maxAgeMs: maxOrderAgeMs(cfg), limit: 6 });
    tracked = c.keep;
    cleanup = { cancelled: c.cancelled, failed: c.failed, closed: c.closed };
  }
  const finish = async (data: Record<string, unknown>) => {
    if (dryRun) return;
    await saveTracked(db, scope, before, tracked, patch);
    // Persist known identities even after cleanup removes them, so later fills remain attributable.
    try {
      const { registerBotOrders } = await import("./bot-volume.server");
      await registerBotOrders(db, scope, [...before, ...tracked]);
    } catch { console.error("[bot-volume] order identity recording failed"); }
    await db.from("project_fn_stats").insert({ ...scope, kind: "tick", data: { symbol, ...data, ...(cleanup ? { cleanup } : {}) } });
  };

  const price = await lb.lbankPrice(symbol);
  const qty = orderQty(cfg);
  if (!price || !(qty > 0)) {
    const results = [{ skipped: !price ? "no_price" : "no_qty", symbol }];
    if (!dryRun && cfg.active_trade_enabled === "true") patch["active_trade_last"] = JSON.stringify({ at: now, skipped: !price ? "no_price" : "no_qty" });
    await finish({ price, results });
    return { results };
  }

  const range = priceRange(price, cfg);
  if (range.auto) {
    // Shown on the Admin page as the current range; the owner's typed limits stay as they were.
    patch["auto_min_price"] = String(Number(range.lo.toPrecision(6)));
    patch["auto_max_price"] = String(Number(range.hi.toPrecision(6)));
  } else if ((range.lo > 0 && price < range.lo) || (range.hi > 0 && price > range.hi)) {
    // Never quote at a clamped price when the market has left the owner's safe range.
    const results = [{ skipped: "price_outside_safe_range", symbol }];
    if (!dryRun && cfg.active_trade_enabled === "true") patch["active_trade_last"] = JSON.stringify({ at: now, skipped: "price_outside_safe_range" });
    await finish({ price, results });
    return { symbol, price, results };
  }

  let signal: Side | "none" = "none";
  if (cfg.signal_enabled === "true") {
    const s = signalFromKlines(await lb.lbankKlines(symbol, signalCandles(cfg)), cfg);
    signal = s.signal;
    patch["last_signal"] = s.signal;
    patch["last_signal_meta"] = JSON.stringify(s.meta).slice(0, 500);
  } else if (cfg.last_signal && cfg.last_signal !== "none") {
    patch["last_signal"] = "none";
  }
  let follow: { coin: string; direction: string; change: number } | null = null;
  if (cfg.follow_coin_enabled === "true") {
    const coin = (cfg.follow_coin_symbol || "btc_usdt").toLowerCase();
    const refNow = await lb.lbankPrice(coin);
    if (refNow) {
      const f = followDirection(refNow, cfg, now);
      follow = { coin, direction: f.direction, change: Number(f.change.toFixed(6)) };
      if (f.refresh) {
        patch["follow_coin_baseline_price"] = String(refNow);
        patch["follow_coin_baseline_ts"] = String(now);
      }
    } else {
      follow = { coin, direction: "unavailable", change: 0 };
    }
  }
  const sides = allowedSides(signal, follow?.direction === "up" || follow?.direction === "down" ? follow.direction : "flat");
  const bias = { signal, follow, buy: sides.buy, sell: sides.sell };

  // Before this run's own orders go in, so the list of the account's open orders it checks is complete.
  let active: Record<string, unknown> | null = null;
  if (!dryRun) {
    try { active = await runActiveTrade(db, lb, scope, cfg, { symbol, price, sides, now, patch }); }
    catch { active = { at: now, skipped: "active_trade_failed" }; patch["active_trade_last"] = JSON.stringify(active); }
    const a: any = active;
    // Tracked like any other bot order: its fills count as bot volume, and a leftover would be cancelled.
    if (a?.ok === true && typeof a.orderId === "string" && a.orderId) tracked.push({ id: a.orderId, s: symbol, t: a.side, p: String(a.price), at: now });
  }

  const q = quotePrices(price, cfg);
  const results: any[] = [];
  for (const o of [{ type: "buy" as Side, price: q.buy }, { type: "sell" as Side, price: q.sell }]) {
    if (!sides[o.type]) continue;
    const amount = cfg.random_size_enabled === "true" ? orderQty(cfg) : qty;
    let r: any = { dryRun: true };
    if (!dryRun) {
      try {
        r = await lb.lbankSignedPost("/v2/supplement/create_order.do", cfg.lbank_api_key, cfg.lbank_secret_key, {
          symbol, type: o.type, price: o.price, amount: String(amount),
        }, lb.proxyFromConfig(cfg));
      } catch (e: any) {
        r = { result: false, msg: String(e?.message ?? "network error").slice(0, 200) };
      }
    }
    const ok = dryRun || r?.result === true || r?.result === "true";
    const id = dryRun ? "" : lb.lbankOrderId(r);
    if (!dryRun && ok && id) tracked.push({ id, s: symbol, t: o.type, p: o.price, at: now });
    results.push({
      ...o, amount, dryRun, ok, orderId: id || null,
      code: r?.error_code ?? null,
      msg: ok ? null : String(r?.msg ?? r?.message ?? "").slice(0, 200) || null,
    });
  }
  if (!results.length) results.push({ skipped: "signal_and_follow_coin_disagree", symbol });
  if (results.some((r) => r.ok && !r.dryRun)) patch["last_trade_at"] = new Date(now).toISOString();
  await finish({ price, results, bias, ...(active ? { active } : {}) });
  return { symbol, price, results, bias, cleanup, active };
}

/**
 * For a bot that is switched off: cancels every order it still has open, a batch per minute,
 * under the same per-account lock as trading so the list of tracked orders has one writer.
 */
export async function runStoppedCleanup(db: any, lb: Lb, scope: Scope, cfg: any, now = Date.now()) {
  if (tradingOn(cfg)) return { skipped: "bot_running" };
  const tracked = parseTracked(cfg.open_orders);
  if (!tracked.length) return { skipped: "nothing_open" };
  if (cfg.auto_cancel_orders === "false") return { skipped: "auto_cancel_off" };
  if (!(cfg.lbank_api_key && cfg.lbank_secret_key)) return { skipped: "missing_api_keys" };
  if (!(await claim(db, scope))) return { skipped: "already_ran_this_minute" };
  // Keep attribution even if a stopped bot's cleanup removes an order before the next volume read.
  try {
    const { registerBotOrders } = await import("./bot-volume.server");
    await registerBotOrders(db, scope, tracked);
  } catch { console.error("[bot-volume] order identity recording failed"); }
  const symbol = (cfg.symbol || "ghd_usdt").toLowerCase();
  const c = await cleanupOrders(lb, cfg, symbol, tracked, { now, maxAgeMs: 0, limit: 20 });
  const left = await saveTracked(db, scope, tracked, c.keep);
  const cleanup = { cancelled: c.cancelled, failed: c.failed, closed: c.closed };
  if (c.cancelled || c.failed || c.closed) await db.from("project_fn_stats").insert({ ...scope, kind: "cleanup", data: { symbol, cleanup } });
  return { cleanup, left: left.length };
}

/** What the Admin page may show of a saved key: its first and last four characters. */
export function keyPreview(key: string | undefined) {
  const k = String(key ?? "").trim();
  if (!k) return null;
  return k.length >= 12 ? `${k.slice(0, 4)}…${k.slice(-4)}` : "••••";
}

/** LBank refusals that mean the key itself is not allowed (bad key, signature, address limit or permission). */
const KEY_REFUSALS = new Set([10004, 10005, 10006, 10007, 10022, 10023, 10024]);
const keyRefused = (r: any) => KEY_REFUSALS.has(Number(r?.error_code)) || /permission|invalid ip|signature|api ?key/i.test(String(r?.msg ?? ""));
const lbMsg = (r: any) => `LBank error ${r?.error_code ?? "unknown"}${r?.msg ? `: ${String(r.msg).slice(0, 160)}` : ""}`;

/** Reads LBank's answer to an open-orders request. */
export function listVerdict(r: any) {
  if (r?.result === true || r?.result === "true") return { ok: true, detail: "LBank returned your open orders." };
  return { ok: false, detail: keyRefused(r) ? `LBank refused this key for reading orders (${lbMsg(r)}).` : `LBank could not list orders (${lbMsg(r)}).` };
}

/**
 * Reads LBank's answer to a cancel request for an order id that does not exist. Nothing can be cancelled by it:
 * a refusal about the order proves the key may cancel, a refusal about the key proves it may not.
 */
export function cancelProbeVerdict(r: any) {
  if (r?.result === true || r?.result === "true") return { ok: false, detail: "LBank gave an unexpected answer to the cancel check." };
  // LBank's usual answer for an order it does not have: a refusal with no error code that hands the order id back.
  const refusedOrder = (r?.result === false || r?.result === "false") && (r?.error_code === undefined || r?.error_code === null) && !r?.msg;
  if (refusedOrder && r?.data?.order_id) return { ok: true, detail: "LBank accepted the cancel request and found no such order, as expected." };
  if (r?.error_code === undefined || r?.error_code === null || Number(r.error_code) >= 100 && Number(r.error_code) < 600) return { ok: false, detail: `LBank did not answer the cancel check (${lbMsg(r)}).` };
  if (keyRefused(r)) return { ok: false, detail: `LBank refused this key for cancelling orders (${lbMsg(r)}).` };
  return { ok: true, detail: `LBank accepted the cancel request and found no such order, as expected (${lbMsg(r)}).` };
}

/** Owner-triggered check of order listing and cancelling. Places no order and can cancel none. */
export async function checkOrderTools(lb: Lb, cfg: Cfg) {
  const symbol = (cfg["symbol"] || "ghd_usdt").toLowerCase();
  const key = cfg["lbank_api_key"] ?? "";
  const secret = cfg["lbank_secret_key"] ?? "";
  const proxy = lb.proxyFromConfig(cfg);
  const post = async (path: string, biz: Record<string, string>) => {
    try { return await lb.lbankSignedPost(path, key, secret, biz, proxy); } catch (e: any) { return { msg: String(e?.name === "TimeoutError" ? "request timed out" : e?.message ?? "network error").slice(0, 160) }; }
  };
  const listed = await post("/v2/orders_info_no_deal.do", { symbol, current_page: "1", page_length: "100" });
  const list = listVerdict(listed);
  const open = list.ok ? await lb.lbankOpenOrders(key, secret, symbol, proxy) : null;
  const mine = parseTracked(cfg["open_orders"]);
  const cancel = cancelProbeVerdict(await post("/v2/cancel_order.do", { symbol, order_id: "pellux-check-no-such-order" }));
  return {
    ok: list.ok && cancel.ok, symbol, list, cancel,
    openOrders: open ? open.ids.size : null,
    botOrders: open ? mine.filter((t) => open.ids.has(t.id)).length : null,
  };
}
