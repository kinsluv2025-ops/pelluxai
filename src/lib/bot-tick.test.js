import { describe, expect, it } from "vitest";
import { allowedSides, cancelProbeVerdict, checkOrderTools, cleanupOrders, initializeTradingRange, listVerdict, followDirection, keyPreview, orderQty, priceRange, quotePrices, runStoppedCleanup, runTick, signalFromKlines, validateOrderRanges, validateActiveTrade, planActiveTrade, parseActiveState, widestSpreadPct, activeTradeSeconds, validateActiveTradeSubmission } from "./bot-tick.server.ts";

describe("owner-selected Ghdtrade one range", () => {
  const scope = { project_id: "251ad423-3c6b-4c0d-9bb1-20a19ad38453", account_id: "owner" };
  function store(saved = {}) {
    const values = { ...saved };
    const writes = [];
    const db = { from: () => ({
      upsert: async (rows, options) => {
        expect(options.ignoreDuplicates).toBe(true);
        writes.push(...rows);
        for (const row of rows) if (!(row.config_key in values)) values[row.config_key] = row.config_value;
        return {};
      },
      select: () => ({ match: async () => ({ data: Object.entries(values).map(([config_key, config_value]) => ({ config_key, config_value })) }) }),
    }) };
    return { db, values, writes };
  }
  it("persists a 2% automatic range without starting trading or changing manual limits", async () => {
    const cfg = { min_price: "0.000001", max_price: "0.000002" };
    const w = store(cfg);
    const result = await initializeTradingRange(w.db, scope, cfg);
    expect(result).toEqual({ ...cfg, auto_price_range: "true", auto_price_band_pct: "2" });
    expect(w.writes.map(r => r.config_key)).toEqual(["auto_price_range", "auto_price_band_pct"]);
    const range = priceRange(0.0000009071, result);
    expect(range.auto).toBe(true);
    expect(range.lo).toBeCloseTo(0.0000009071 * 0.98, 14);
    expect(range.hi).toBeCloseTo(0.0000009071 * 1.02, 14);
  });
  it("leaves the older bot unchanged", async () => {
    const cfg = { min_price: "0.000001" };
    const w = store(cfg);
    expect(await initializeTradingRange(w.db, { ...scope, project_id: "e01370de-6b40-423a-beb6-d769c367e91a" }, cfg)).toEqual(cfg);
    expect(w.writes).toEqual([]);
  });
  it("preserves saved settings, including an explicit manual range", async () => {
    const cfg = { auto_price_range: "false", auto_price_band_pct: "5" };
    const w = store(cfg);
    expect(await initializeTradingRange(w.db, scope, cfg)).toEqual(cfg);
    expect(w.writes).toEqual([]);
  });
  it("keeps a concurrent owner save rather than returning stale defaults", async () => {
    const w = store({ auto_price_range: "false", auto_price_band_pct: "3" });
    expect(await initializeTradingRange(w.db, scope, {})).toEqual(w.values);
    expect(w.values.auto_price_range).toBe("false");
  });
});

describe("bot uses Admin page settings", () => {
  it("raises the target spread to the admin's min spread", () => {
    const q = quotePrices(1, { spread_pct: "0.1", min_spread_pct: "0.5", price_decimals: "4" });
    expect(q.buy).toBe("0.9950");
    expect(q.sell).toBe("1.0050");
  });

  it("caps the target spread at the admin's max spread", () => {
    const q = quotePrices(1, { spread_pct: "2", max_spread_pct: "1", price_decimals: "4" });
    expect(q.buy).toBe("0.9900");
    expect(q.sell).toBe("1.0100");
  });

  it("places no orders when live trading is switched off", async () => {
    const r = await runTick({}, {}, { project_id: "p", account_id: "a" }, {
      is_running: "true", live_trading_enabled: "false", lbank_api_key: "k", lbank_secret_key: "s",
    }, false);
    expect(r.results[0].skipped).toBe("live_trading_disabled");
  });

  it("uses min/max order when Fixed order size is empty", () => {
    expect(orderQty({ min_order: "2000000", max_order: "50000000" }, () => 0)).toBe(2000000);
    expect(orderQty({ min_order: "2000000", max_order: "50000000" }, () => 1)).toBe(50000000);
  });

  it("runs only once per minute: a second caller places no orders", async () => {
    let lockFree = true;
    const orders = [];
    const db = {
      rpc: async () => { const ok = lockFree; lockFree = false; return { data: ok, error: null }; },
      from: () => ({ insert: async () => ({}), upsert: async () => ({}) }),
    };
    const lb = {
      lbankPrice: async () => 0.000001,
      lbankSignedPost: async (_p, _k, _s, body) => { orders.push(body); return { result: true }; },
      lbankOrderId: () => "",
      proxyFromConfig: () => undefined,
    };
    const cfg = { is_running: "true", lbank_api_key: "k", lbank_secret_key: "s", min_order: "2000000", max_order: "2000000" };
    const scope = { project_id: "p", account_id: "a" };
    const [a, b] = await Promise.all([runTick(db, lb, scope, cfg, false), runTick(db, lb, scope, cfg, false)]);
    expect(orders.length).toBe(2); // one buy + one sell, not four
    expect([a, b].filter((r) => r.results[0].skipped === "already_ran_this_minute").length).toBe(1);
  });
});

const MIN = 60_000;
const NOW = 1_800_000_000_000;
const scope = { project_id: "p", account_id: "a" };

/** A fake LBank and settings store that record what the runner did. */
function world({ open = [], price = 0.000001, refPrice = 50000, klines = null, cancelOk = true } = {}) {
  const w = { orders: [], cancelled: [], saved: {}, stats: [], nextId: 100 };
  w.db = {
    rpc: async () => ({ data: true, error: null }),
    from: (table) => ({
      insert: async (row) => { if (table === "project_fn_stats") w.stats.push(row); return {}; },
      upsert: async (rows) => { for (const r of rows) w.saved[r.config_key] = r.config_value; return {}; },
      select: () => ({ match: () => ({ maybeSingle: async () => ({ data: w.stored === undefined ? null : { config_value: w.stored } }) }) }),
    }),
  };
  w.lb = {
    lbankPrice: async (symbol) => (symbol === "ghd_usdt" ? price : refPrice),
    lbankKlines: async () => klines,
    lbankSignedPost: async (_p, _k, _s, body) => { w.orders.push(body); return { result: true, data: { order_id: String(w.nextId++) } }; },
    lbankOrderId: (r) => String(r?.data?.order_id ?? ""),
    lbankOpenOrders: async () => (open === null ? null : { ids: new Set(open), complete: true }),
    lbankCancelOrder: async (_k, _s, _sym, id) => { w.cancelled.push(id); return cancelOk; },
    proxyFromConfig: () => null,
  };
  return w;
}
const running = { is_running: "true", lbank_api_key: "k", lbank_secret_key: "s", qty: "1000000", price_decimals: "10" };
const tracked = (...list) => JSON.stringify(list.map(([id, ageMin]) => ({ id, s: "ghd_usdt", t: "buy", p: "0.000001", at: NOW - ageMin * MIN })));

describe("older open orders are checked and cancelled", () => {
  it("cancels the bot's unfilled orders once they pass the time limit and keeps newer ones", async () => {
    const w = world({ open: ["old", "new"] });
    const r = await runTick(w.db, w.lb, scope, { ...running, order_max_age_min: "5", open_orders: tracked(["old", 6], ["new", 2]) }, false, NOW);
    expect(w.cancelled).toEqual(["old"]);
    expect(r.cleanup).toEqual({ cancelled: 1, failed: 0, closed: 0 });
    // Still tracked: the newer order plus the buy and sell just placed.
    expect(JSON.parse(w.saved.open_orders).map((o) => o.id)).toEqual(["new", "100", "101"]);
  });

  it("uses five minutes when no limit is set", async () => {
    const w = world({ open: ["a", "b"] });
    await runTick(w.db, w.lb, scope, { ...running, open_orders: tracked(["a", 5], ["b", 4]) }, false, NOW);
    expect(w.cancelled).toEqual(["a"]);
  });

  it("stops tracking an order LBank no longer lists, without cancelling it", async () => {
    const w = world({ open: [] });
    const r = await runTick(w.db, w.lb, scope, { ...running, open_orders: tracked(["filled", 30]) }, false, NOW);
    expect(w.cancelled).toEqual([]);
    expect(r.cleanup.closed).toBe(1);
  });

  it("keeps an order whose cancel failed so the next run tries again", async () => {
    const w = world({ open: ["stuck"], cancelOk: false });
    const c = await cleanupOrders(w.lb, running, "ghd_usdt", JSON.parse(tracked(["stuck", 10])), { now: NOW, maxAgeMs: 5 * MIN, limit: 6 });
    expect(c.failed).toBe(1);
    expect(c.keep.map((o) => o.id)).toEqual(["stuck"]);
  });

  it("never cancels an order the bot did not place", async () => {
    const w = world({ open: ["mine", "placed-by-hand"] });
    await runTick(w.db, w.lb, scope, { ...running, open_orders: tracked(["mine", 9]) }, false, NOW);
    expect(w.cancelled).toEqual(["mine"]);
  });

  it("leaves orders alone when automatic cancelling is switched off", async () => {
    const w = world({ open: ["old"] });
    await runTick(w.db, w.lb, scope, { ...running, auto_cancel_orders: "false", open_orders: tracked(["old", 600]) }, false, NOW);
    expect(w.cancelled).toEqual([]);
  });

  it("after Stop, cancels every order the bot still has open and places none", async () => {
    const w = world({ open: ["a", "b"] });
    const r = await runStoppedCleanup(w.db, w.lb, scope, { ...running, is_running: "false", open_orders: tracked(["a", 1], ["b", 0]) }, NOW);
    expect(w.cancelled).toEqual(["a", "b"]);
    expect(w.orders).toEqual([]);
    expect(r.left).toBe(0);
    expect(w.saved.open_orders).toBe("[]");
    expect(w.stats[0].kind).toBe("cleanup");
  });

  it("keeps an order another overlapping run placed meanwhile", async () => {
    const w = world({ open: ["old", "other"] });
    w.stored = tracked(["old", 6], ["other", 0]);
    await runTick(w.db, w.lb, scope, { ...running, open_orders: tracked(["old", 6]) }, false, NOW);
    expect(w.cancelled).toEqual(["old"]);
    expect(JSON.parse(w.saved.open_orders).map((o) => o.id)).toEqual(["other", "100", "101"]);
  });

  it("a test run changes nothing on LBank", async () => {
    const w = world({ open: ["old"] });
    await runTick(w.db, w.lb, scope, { ...running, open_orders: tracked(["old", 60]) }, true, NOW);
    expect(w.cancelled).toEqual([]);
    expect(w.orders).toEqual([]);
    expect(w.saved).toEqual({});
  });
});

describe("Follow Coin decides which side trades", () => {
  const base = { follow_coin_baseline_price: "50000", follow_coin_baseline_ts: String(NOW - MIN), follow_coin_flat_pct: "0.0005" };
  it("reference coin up means buys only, down means sells only, flat means both", () => {
    expect(followDirection(50100, base, NOW).direction).toBe("up");
    expect(followDirection(49900, base, NOW).direction).toBe("down");
    expect(followDirection(50010, base, NOW).direction).toBe("flat");
    expect(allowedSides("none", "up")).toEqual({ buy: true, sell: false });
    expect(allowedSides("none", "down")).toEqual({ buy: false, sell: true });
    expect(allowedSides("none", "flat")).toEqual({ buy: true, sell: true });
  });

  it("places only a buy when the followed coin rose", async () => {
    const w = world({ refPrice: 50100 });
    await runTick(w.db, w.lb, scope, { ...running, ...base, follow_coin_enabled: "true", follow_coin_symbol: "btc_usdt" }, false, NOW);
    expect(w.orders.map((o) => o.type)).toEqual(["buy"]);
    expect(w.saved.follow_coin_baseline_price).toBe("50100");
  });

  it("places only a sell when the followed coin fell", async () => {
    const w = world({ refPrice: 49900 });
    await runTick(w.db, w.lb, scope, { ...running, ...base, follow_coin_enabled: "true" }, false, NOW);
    expect(w.orders.map((o) => o.type)).toEqual(["sell"]);
  });

  it("is ignored while switched off", async () => {
    const w = world({ refPrice: 49900 });
    await runTick(w.db, w.lb, scope, { ...running, ...base }, false, NOW);
    expect(w.orders.map((o) => o.type)).toEqual(["buy", "sell"]);
  });

  it("does not judge direction from a price remembered before a long stop", () => {
    const old = { ...base, follow_coin_baseline_ts: String(NOW - 120 * MIN) };
    expect(followDirection(60000, old, NOW)).toMatchObject({ direction: "flat", refresh: true });
  });
});

describe("signal settings decide which side trades", () => {
  // 60 quiet minutes at price 1, then one minute with the given close and volume.
  const candles = (close, vol) => [...Array.from({ length: 60 }, (_, i) => [i, 1, 1, 1, 1, 10]), [60, 1, 1, 1, close, vol]];
  const cfg = { signal_vol_mult: "2", signal_ma_short: "20", signal_ma_long: "50" };

  it("volume spike above the average price is buy, below is sell, no spike is both sides", () => {
    expect(signalFromKlines(candles(1.2, 100), cfg).signal).toBe("buy");
    expect(signalFromKlines(candles(0.8, 100), cfg).signal).toBe("sell");
    expect(signalFromKlines(candles(1.2, 10), cfg).signal).toBe("none");
  });

  it("a higher volume multiplier needs a bigger spike", () => {
    expect(signalFromKlines(candles(1.2, 100), { ...cfg, signal_vol_mult: "10" }).signal).toBe("none");
  });

  it("places only a sell on a sell signal and saves it for the Admin page", async () => {
    const w = world({ klines: candles(0.8, 100) });
    await runTick(w.db, w.lb, scope, { ...running, ...cfg, signal_enabled: "true" }, false, NOW);
    expect(w.orders.map((o) => o.type)).toEqual(["sell"]);
    expect(w.saved.last_signal).toBe("sell");
  });

  it("trades both sides when signals are off", async () => {
    const w = world({ klines: candles(0.8, 100) });
    await runTick(w.db, w.lb, scope, { ...running, ...cfg }, false, NOW);
    expect(w.orders.map((o) => o.type)).toEqual(["buy", "sell"]);
  });

  it("places nothing when the signal and Follow Coin point opposite ways", async () => {
    const w = world({ klines: candles(1.2, 100), refPrice: 49900 });
    const r = await runTick(w.db, w.lb, scope, { ...running, ...cfg, signal_enabled: "true", follow_coin_enabled: "true", follow_coin_baseline_price: "50000", follow_coin_baseline_ts: String(NOW - MIN) }, false, NOW);
    expect(w.orders).toEqual([]);
    expect(r.results[0].skipped).toBe("signal_and_follow_coin_disagree");
  });
});

describe("price range protection", () => {
  it("auto range is the live price plus and minus the band", () => {
    const r = priceRange(100, { auto_price_range: "true", auto_price_band_pct: "25", min_price: "1", max_price: "2" });
    expect(r.lo).toBe(75);
    expect(r.hi).toBe(125);
  });

  it("auto range replaces stale typed limits and saves the new range", async () => {
    const w = world({ price: 0.000001 });
    await runTick(w.db, w.lb, scope, { ...running, auto_price_range: "true", auto_price_band_pct: "25", min_price: "5", max_price: "9" }, false, NOW);
    expect(w.orders.length).toBe(2);
    expect(Number(w.saved.auto_min_price)).toBeCloseTo(0.00000075, 12);
    expect(Number(w.saved.auto_max_price)).toBeCloseTo(0.00000125, 12);
    // The owner's typed limits are left as they were.
    expect(w.saved.min_price).toBeUndefined();
  });

  it("an auto band narrower than the owner's spread no longer pins every order to one price", () => {
    const q = quotePrices(100, { auto_price_range: "true", auto_price_band_pct: "1", spread_pct: "5", price_decimals: "2" });
    expect(q.buy).toBe("95.00");
    expect(q.sell).toBe("105.00");
  });

  it("a 0.2% auto band is kept as typed instead of being raised to 1%", () => {
    const r = priceRange(100, { auto_price_range: "true", auto_price_band_pct: "0.2", spread_pct: "0.1" });
    expect(r.lo).toBeCloseTo(99.8, 10);
    expect(r.hi).toBeCloseTo(100.2, 10);
  });

  it("the owner's 0.5–3% varied spread applies in full with a 0.2% auto band", () => {
    const cfg = { auto_price_range: "true", auto_price_band_pct: "0.2", random_spread_enabled: "true", order_min_spread_pct: "0.5", order_max_spread_pct: "3", price_decimals: "10" };
    const low = quotePrices(0.0000009627, cfg, () => 0), high = quotePrices(0.0000009627, cfg, () => 1);
    expect(low.buy).toBe("0.0000009579");
    expect(high.buy).toBe("0.0000009338");
    expect(low.sell).toBe("0.0000009675");
    expect(high.sell).toBe("0.0000009916");
    expect(widestSpreadPct(cfg)).toBe(3);
    expect(priceRange(100, cfg).lo).toBeCloseTo(97, 10);
  });

  it("places no orders when the live price is outside the typed safe range", async () => {
    const w = world({ price: 0.000001 });
    const r = await runTick(w.db, w.lb, scope, { ...running, min_price: "0.000002", max_price: "0.000003" }, false, NOW);
    expect(w.orders).toEqual([]);
    expect(r.results[0].skipped).toBe("price_outside_safe_range");
  });
});

describe("monitoring records", () => {
  it("records each order as accepted or rejected with LBank's reason", async () => {
    const w = world();
    w.lb.lbankSignedPost = async (_p, _k, _s, body) => (body.type === "buy" ? { result: true, data: { order_id: "1" } } : { result: false, error_code: 10016, msg: "Insufficient balance" });
    await runTick(w.db, w.lb, scope, running, false, NOW);
    const results = w.stats[0].data.results;
    expect(results.map((x) => [x.type, x.ok, x.msg])).toEqual([["buy", true, null], ["sell", false, "Insufficient balance"]]);
    // Only the accepted order is tracked for later cancelling.
    expect(JSON.parse(w.saved.open_orders).map((o) => o.id)).toEqual(["1"]);
  });

  it("shows only the ends of a saved key", () => {
    expect(keyPreview("abcd1234efgh5678")).toBe("abcd…5678");
    expect(keyPreview("short")).toBe("••••");
    expect(keyPreview("")).toBe(null);
  });
});

describe("order listing and cancelling check", () => {
  it("passes when LBank lists orders and says the made-up order does not exist", async () => {
    const calls = [];
    const lb = {
      proxyFromConfig: () => null,
      lbankSignedPost: async (path, _k, _s, body) => { calls.push([path, body]); return path.includes("cancel") ? { result: false, error_code: 10025, msg: "Order does not exist" } : { result: true, data: { orders: [{ order_id: "7" }] } }; },
      lbankOpenOrders: async () => ({ ids: new Set(["7", "9"]), complete: true }),
    };
    const r = await checkOrderTools(lb, { lbank_api_key: "k", lbank_secret_key: "s", open_orders: JSON.stringify([{ id: "7", at: 1 }]) });
    expect(r).toMatchObject({ ok: true, openOrders: 2, botOrders: 1 });
    // No order is ever created, and the only cancel names an order that cannot exist.
    expect(calls.map(([p]) => p)).toEqual(["/v2/orders_info_no_deal.do", "/v2/cancel_order.do"]);
    expect(calls[1][1].order_id).toBe("pellux-check-no-such-order");
  });

  it("fails when the key is refused for its address or permission", () => {
    const refused = { result: false, error_code: 10022, msg: "API Key permission denied, Invalid IP or permissions" };
    expect(listVerdict(refused).ok).toBe(false);
    expect(cancelProbeVerdict(refused).ok).toBe(false);
  });

  it("passes when LBank refuses the made-up order without an error code and hands its id back", () => {
    const r = cancelProbeVerdict({ result: false, data: { order_id: "pellux-check-no-such-order" }, ts: 1798221865334 });
    expect(r.ok).toBe(true);
    expect(r.detail).not.toContain("unknown");
  });

  it("fails on an empty or unreadable answer", () => {
    expect(cancelProbeVerdict({}).ok).toBe(false);
    expect(cancelProbeVerdict({ result: false }).ok).toBe(false);
    expect(cancelProbeVerdict({ result: false, data: { order_id: "x" }, error_code: 10007, msg: "Invalid signature" }).ok).toBe(false);
  });

  it("fails when LBank cannot be reached", () => {
    expect(cancelProbeVerdict({ msg: "request timed out" }).ok).toBe(false);
    expect(cancelProbeVerdict({ error_code: 502 }).ok).toBe(false);
  });
});

describe("optional independently varied order ranges", () => {
  const cfg = { random_spread_enabled: "true", order_min_spread_pct: "0.1", order_max_spread_pct: "0.5", random_size_enabled: "true", order_min_qty: "2000000", order_max_qty: "8000000", qty: "6538768", price_decimals: "10" };
  it("samples separate buy and sell spreads within the selected bounds", () => {
    const samples = [0, 1];
    const q = quotePrices(0.0000009627, cfg, () => samples.shift());
    expect(q.buy).toBe("0.0000009617");
    expect(q.sell).toBe("0.0000009675");
    expect(quotePrices(0.0000009627, cfg, () => 0.5).buy).not.toBe(q.buy);
  });
  it("uses the enabled size range instead of the fixed quantity", () => {
    expect(orderQty(cfg, () => 0)).toBe(2000000);
    expect(orderQty(cfg, () => 1)).toBe(8000000);
    expect(orderQty(cfg, () => 0.5)).toBe(5000000);
  });
  it("leaves existing fixed prices and amounts unchanged when disabled", () => {
    const fixed = { ...cfg, random_spread_enabled: "false", random_size_enabled: "false", spread_pct: "0.5" };
    expect(orderQty(fixed, () => 0)).toBe(6538768);
    expect(quotePrices(0.0000009627, fixed, () => 0).buy).toBe("0.0000009579");
  });
  it("keeps varied quotes within the owner's safe price bounds", () => {
    const q = quotePrices(1, { ...cfg, min_price: "0.998", max_price: "1.002", price_decimals: "4" }, () => 1);
    expect(q.buy).toBe("0.9980"); expect(q.sell).toBe("1.0020");
  });
  it("rejects invalid spread bounds, sizes and switches", () => {
    expect(validateOrderRanges(cfg)).toBeNull();
    for (const change of [{ order_min_spread_pct: "0" }, { order_max_spread_pct: "6" }, { order_min_spread_pct: "1" }, { order_min_qty: "0" }, { order_max_qty: "1" }, { order_min_qty: "1.5" }, { order_max_qty: "Infinity" }, { random_size_enabled: "yes" }]) expect(validateOrderRanges({ ...cfg, ...change })).not.toBeNull();
    expect(validateOrderRanges({ random_size_enabled: "false", random_spread_enabled: "false" })).toBeNull();
  });
  it("places no orders and cancels none with invalid enabled bounds", async () => {
    const result = await runTick({}, {}, { project_id: "p", account_id: "a" }, { ...cfg, is_running: "true", lbank_api_key: "k", lbank_secret_key: "s", order_max_qty: "1" }, false);
    expect(result.results).toEqual([{ skipped: "invalid_order_ranges" }]);
  });
  it("samples each order size independently and records the actual submitted amounts", async () => {
    const { vi } = await import("vitest");
    const sample = vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0).mockReturnValueOnce(1).mockReturnValueOnce(0).mockReturnValueOnce(1);
    const posted = [], saved = [];
    const db = { rpc: async () => ({ data: true }), from: () => ({ select: () => ({ match: () => ({ maybeSingle: async () => ({ data: null }) }) }), upsert: async () => ({}), insert: async row => { saved.push(row); return {}; } }) };
    const lb = { lbankPrice: async () => 0.0000009627, lbankSignedPost: async (_p,_k,_s,body) => { posted.push(body); return { result: true }; }, lbankOrderId: () => "", proxyFromConfig: () => null };
    try {
      const r = await runTick(db,lb,{project_id:"p",account_id:"a"},{...cfg,is_running:"true",lbank_api_key:"k",lbank_secret_key:"s"},false);
      expect(posted.map(o => o.amount)).toEqual(["2000000", "8000000"]);
      expect(r.results.map(o => o.amount)).toEqual([2000000,8000000]);
      expect(saved[0].data.results.map(o => o.amount)).toEqual([2000000,8000000]);
    } finally { sample.mockRestore(); }
  });
});

describe("optional active trades against other traders' orders", () => {
  const on = { active_trade_enabled: "true", active_trade_max_usdt: "5", active_trade_daily_usdt: "20", active_trade_every_sec: "300", active_trade_max_distance_pct: "1" };
  const depth = { asks: [["0.00000101", "9000000"], ["0.00000102", "5000000"]], bids: [["0.00000099", "3000000"], ["0.00000098", "5000000"]] };
  const book = (w, { d = depth, own = { buy: [], sell: [] } } = {}) => {
    w.lb.lbankDepth = async () => d; w.lb.lbankOpenOrderPrices = async () => own;
    w.db.rpc = async (name, args) => {
      if (name === "reserve_project_active_trade_seconds") w.saved.active_trade_state = JSON.stringify({ day: new Date(args._now_ms).toISOString().slice(0, 10), spent: args._notional, last_at: args._now_ms, last_side: args._side });
      return { data: true };
    };
    return w;
  };
  const types = (w) => w.orders.map((o) => o.type);

  it("is off unless the owner switches it on", async () => {
    const w = book(world());
    const r = await runTick(w.db, w.lb, scope, running, false, NOW);
    expect(types(w)).toEqual(["buy", "sell"]);
    expect(r.active).toBeNull();
    expect(w.saved.active_trade_state).toBeUndefined();
  });

  it("buys the nearest sell order of another trader, capped by the per-trade USDT limit", async () => {
    const w = book(world());
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(w.orders[0]).toEqual({ symbol: "ghd_usdt", type: "buy_ioc", price: "0.00000101", amount: "4950495" });
    expect(types(w)).toEqual(["buy_ioc", "buy", "sell"]);
    expect(r.active.ok).toBe(true);
    expect(r.active.usdt).toBeLessThanOrEqual(5);
    const state = JSON.parse(w.saved.active_trade_state);
    expect(state.last_side).toBe("buy");
    expect(state.spent).toBeCloseTo(4950495 * 0.00000101, 8);
    // The order is recorded as the bot's own, so its fills count as bot volume.
    expect(JSON.parse(w.saved.open_orders).some((t) => t.id === "100" && t.t === "buy")).toBe(true);
    expect(w.stats[0].data.active.side).toBe("buy");
  });

  it("alternates to a sell next time and never takes more than the nearest level holds", async () => {
    const w = book(world());
    w.stored = undefined;
    await runTick(w.db, w.lb, scope, { ...running, ...on, active_trade_max_usdt: "50", active_trade_daily_usdt: "100", active_trade_state: JSON.stringify({ day: "2027-01-15", spent: 0, last_at: NOW - 6 * MIN, last_side: "buy" }) }, false, NOW);
    expect(w.orders[0]).toEqual({ symbol: "ghd_usdt", type: "sell_ioc", price: "0.00000099", amount: "3000000" });
  });

  it("never trades with the account's own order at the nearest price", () => {
    const cfg = on;
    expect(planActiveTrade({ side: "buy", price: 0.000001, depth, own: { buy: [], sell: [0.00000101] }, cfg, spent: 0 })).toEqual({ skipped: "nearest_order_is_your_own" });
    expect(planActiveTrade({ side: "sell", price: 0.000001, depth, own: { buy: [0.00000099], sell: [] }, cfg, spent: 0 })).toEqual({ skipped: "nearest_order_is_your_own" });
    // An own order deeper in the book is out of reach of an order priced at the nearest level.
    expect(planActiveTrade({ side: "buy", price: 0.000001, depth, own: { buy: [], sell: [0.00000102] }, cfg, spent: 0 }).price).toBe("0.00000101");
  });

  it("sends nothing when its own orders are nearest on both sides, and still places the usual orders", async () => {
    const w = book(world(), { own: { buy: [0.00000099], sell: [0.00000101] } });
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(types(w)).toEqual(["buy", "sell"]);
    expect(r.active).toMatchObject({ side: "buy", skipped: "nearest_order_is_your_own", other: { side: "sell", skipped: "nearest_order_is_your_own" } });
    expect(w.saved.active_trade_state).toBeUndefined();
  });

  it("tries the other side when its own order blocks the first side, sending one order only", async () => {
    const w = book(world(), { own: { buy: [], sell: [0.00000101] } });
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(types(w)).toEqual(["sell_ioc", "buy", "sell"]);
    expect(w.orders[0]).toEqual({ symbol: "ghd_usdt", type: "sell_ioc", price: "0.00000099", amount: "3000000" });
    expect(r.active.side).toBe("sell");
    expect(JSON.parse(w.saved.active_trade_state).last_side).toBe("sell");
  });

  it("tries the other side when the first side is outside the chosen distance", async () => {
    const far = { asks: [["0.00000103", "9000000"]], bids: [["0.00000099", "9000000"]] };
    const w = book(world(), { d: far });
    await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(types(w)).toEqual(["sell_ioc", "buy", "sell"]);
  });

  it("does not try the other side when the daily limit is used up", async () => {
    const spent = book(world());
    const a = await runTick(spent.db, spent.lb, scope, { ...running, ...on, active_trade_state: JSON.stringify({ day: new Date(NOW).toISOString().slice(0, 10), spent: 20, last_at: 0, last_side: "" }) }, false, NOW);
    expect(a.active.skipped).toBe("daily_limit_reached");
    expect(a.active.other).toBeUndefined();
    expect(types(spent)).toEqual(["buy", "sell"]);
  });

  it("sends nothing when the account's open orders or the order book cannot be read", async () => {
    const a = book(world()); a.lb.lbankOpenOrderPrices = async () => null;
    expect((await runTick(a.db, a.lb, scope, { ...running, ...on }, false, NOW)).active.skipped).toBe("own_orders_unreadable");
    const b = book(world()); b.lb.lbankDepth = async () => null;
    expect((await runTick(b.db, b.lb, scope, { ...running, ...on }, false, NOW)).active.skipped).toBe("order_book_unavailable");
    expect(types(a).concat(types(b)).filter((t) => t.endsWith("_ioc"))).toEqual([]);
  });

  it("records the wait for the owner's seconds between trades", async () => {
    const w = book(world());
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on, active_trade_state: JSON.stringify({ day: "2027-01-15", spent: 0, last_at: NOW - 2 * MIN, last_side: "buy" }) }, false, NOW);
    expect(types(w)).toEqual(["buy", "sell"]);
    expect(r.active.skipped).toBe("waiting_for_interval");
    expect(JSON.parse(w.saved.active_trade_last).remainingSeconds).toBe(180);
  });

  it("stops at the daily USDT limit and starts again the next UTC day", () => {
    const day = new Date(NOW).toISOString().slice(0, 10);
    const spentToday = parseActiveState(JSON.stringify({ day, spent: 19.5, last_at: 1, last_side: "sell" }), NOW);
    expect(planActiveTrade({ side: "buy", price: 0.000001, depth, own: { buy: [], sell: [] }, cfg: on, spent: spentToday.spent })).toEqual({ skipped: "daily_limit_reached" });
    expect(parseActiveState(JSON.stringify({ day: "2020-01-01", spent: 19.5, last_at: 1, last_side: "sell" }), NOW).spent).toBe(0);
    const partly = planActiveTrade({ side: "buy", price: 0.000001, depth, own: { buy: [], sell: [] }, cfg: on, spent: 17 });
    expect(partly.notional).toBeLessThanOrEqual(3);
  });

  it("skips a nearest order further from the market price than the owner allows", () => {
    const far = { asks: [["0.00000103", "9000000"]], bids: [] };
    expect(planActiveTrade({ side: "buy", price: 0.000001, depth: far, own: { buy: [], sell: [] }, cfg: on, spent: 0 })).toEqual({ skipped: "nearest_order_too_far" });
    expect(planActiveTrade({ side: "sell", price: 0.000001, depth: far, own: { buy: [], sell: [] }, cfg: on, spent: 0 })).toEqual({ skipped: "no_orders_to_trade_against" });
  });

  it("sends nothing when the spend cannot be written down first", async () => {
    const w = book(world());
    w.db.rpc = async (name) => name === "reserve_project_active_trade_seconds" ? { error: { message: "down" } } : { data: true };
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(types(w)).toEqual(["buy", "sell"]);
    expect(r.active.skipped).toBe("could_not_record_limit");
  });

  it("uses the spend stored now rather than the copy read when the run began", async () => {
    const w = book(world());
    const day = new Date(NOW).toISOString().slice(0, 10);
    w.stored = JSON.stringify({ day, spent: 19.9, last_at: NOW - 10 * MIN, last_side: "sell" });
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(r.active.skipped).toBe("daily_limit_reached");
    expect(types(w)).toEqual(["buy", "sell"]);
  });

  it("keeps the spend counted when LBank refuses the order", async () => {
    const w = book(world());
    const post = w.lb.lbankSignedPost;
    w.lb.lbankSignedPost = async (p, k, s, body) => (body.type.endsWith("_ioc") ? (w.orders.push(body), { result: false, error_code: 10016, msg: "Insufficient balance" }) : post(p, k, s, body));
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(r.active.ok).toBe(false);
    expect(r.active.orderId).toBeNull();
    expect(JSON.parse(w.saved.active_trade_state).spent).toBeGreaterThan(4.9);
    expect(JSON.parse(w.saved.active_trade_last).msg).toBe("Insufficient balance");
  });

  it("a test run sends no active trade", async () => {
    const w = book(world());
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, true, NOW);
    expect(w.orders).toEqual([]);
    expect(r.active).toBeNull();
  });

  it("accepts only complete, bounded settings", () => {
    expect(validateActiveTrade(on)).toBeNull();
    expect(validateActiveTrade({ active_trade_enabled: "false" })).toBeNull();
    expect(validateActiveTrade({})).toBeNull();
    for (const change of [{ active_trade_max_usdt: "0.5" }, { active_trade_max_usdt: "1001" }, { active_trade_max_usdt: "" }, { active_trade_daily_usdt: "4" }, { active_trade_daily_usdt: "Infinity" }, { active_trade_every_sec: "0" }, { active_trade_every_sec: "2.5" }, { active_trade_every_sec: "86401" }, { active_trade_max_distance_pct: "0.01" }, { active_trade_max_distance_pct: "6" }, { active_trade_enabled: "yes" }]) expect(validateActiveTrade({ ...on, ...change })).not.toBeNull();
  });

  it("allows owner daily budgets above 100000 without relaxing the per-trade cap", () => {
    for (const daily of ["100001", "250000", "10000000"]) expect(validateActiveTrade({ ...on, active_trade_daily_usdt: daily })).toBeNull();
    expect(validateActiveTrade({ ...on, active_trade_max_usdt: "1001", active_trade_daily_usdt: "250000" })).not.toBeNull();
  });

  it("accepts complete seconds or legacy minute submissions but not missing or mixed units", () => {
    expect(validateActiveTradeSubmission(on)).toBeNull();
    const { active_trade_every_sec, ...rest } = on;
    expect(validateActiveTradeSubmission({ ...rest, active_trade_every_min: "5" })).toBeNull();
    expect(activeTradeSeconds({ ...rest, active_trade_every_min: "5" })).toBe(300);
    expect(validateActiveTradeSubmission(rest)).not.toBeNull();
    expect(validateActiveTradeSubmission({ ...on, active_trade_every_min: "5" })).not.toBeNull();
    expect(validateActiveTradeSubmission({ ...on, active_trade_last: "forged" })).not.toBeNull();
  });

  it("honours exact seconds with no early timing allowance", async () => {
    for (const elapsed of [29000, 30000]) {
      const w = book(world());
      const r = await runTick(w.db, w.lb, scope, { ...running, ...on, active_trade_every_sec: "30", active_trade_state: JSON.stringify({ day: "2027-01-15", spent: 0, last_at: NOW - elapsed, last_side: "sell" }) }, false, NOW);
      if (elapsed === 29000) { expect(r.active.skipped).toBe("waiting_for_interval"); expect(types(w)).toEqual(["buy", "sell"]); }
      else expect(r.active.ok).toBe(true);
    }
  });

  it("persists failed checks rather than leaving the status absent", async () => {
    const w = book(world()); w.lb.lbankDepth = async () => { throw Error("unavailable"); };
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(r.active.skipped).toBe("active_trade_failed");
    expect(JSON.parse(w.saved.active_trade_last)).toEqual({ at: NOW, skipped: "active_trade_failed" });
    expect(types(w)).toEqual(["buy", "sell"]);
  });

  it("records early skipped checks and never sends an order for them", async () => {
    for (const [change, reason] of [[{ is_running: "false" }, "bot_not_running"], [{ live_trading_enabled: "false" }, "live_trading_disabled"], [{ lbank_api_key: "" }, "missing_api_keys"], [{ random_spread_enabled: "true", order_min_spread_pct: "bad" }, "invalid_order_ranges"]]) {
      const w = book(world()); await runTick(w.db, w.lb, scope, { ...running, ...on, ...change }, false, NOW);
      expect(JSON.parse(w.saved.active_trade_last).skipped).toBe(reason);
      expect(w.orders).toEqual([]);
    }
    const w = book(world({ price: null })); await runTick(w.db, w.lb, scope, { ...running, ...on }, false, NOW);
    expect(JSON.parse(w.saved.active_trade_last).skipped).toBe("no_price");
    expect(w.orders).toEqual([]);
  });

  it("switched on with unusable limits it sends no active trade", async () => {
    const w = book(world());
    const r = await runTick(w.db, w.lb, scope, { ...running, ...on, active_trade_max_usdt: "" }, false, NOW);
    expect(r.active.skipped).toBe("invalid_active_trade_settings");
    expect(types(w)).toEqual(["buy", "sell"]);
  });
});

describe("active trades keep manual safe price bounds", () => {
  it("refuses an external order outside the owner's safe range", () => {
    expect(planActiveTrade({ side: "buy", price: 1, depth: { asks: [["1.01", "10"]], bids: [] }, own: { buy: [], sell: [] }, cfg: { min_price: "0.99", max_price: "1.005", active_trade_max_usdt: "5", active_trade_daily_usdt: "20", active_trade_max_distance_pct: "2" }, spent: 0 })).toEqual({ skipped: "price_outside_safe_range" });
  });
});
