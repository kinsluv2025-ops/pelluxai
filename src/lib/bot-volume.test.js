import { describe, expect, it } from "vitest";
import { confirmedBotVolume, lbankHistoryDate, parseLbankFills, readLbankFills, registerBotOrders } from "./bot-volume.server";

const now = Date.parse("2026-12-26T11:00:00Z");
const cfg = { lbank_api_key: "test-key", lbank_secret_key: "test-secret" };
const scope = { project_id: "project-one", account_id: "account-one" };
const trade = (id = "fill-one", extra = {}) => ({ symbol: "ghd_usdt", id, orderId: "bot-order", qty: "2000000", quoteQty: "1.9200", price: "0.00000096", time: now - 1000, isBuyer: true, ...extra });
const answer = rows => ({ result: true, data: rows });
const exchange = fn => ({ proxyFromConfig: () => null, lbankSignedPost: fn });

describe("confirmed real fills, not order submissions", () => {
  it("counts only the executed portion of a partial fill with actual quote amount", () => {
    expect(parseLbankFills(answer([trade()]), "ghd_usdt")[0]).toMatchObject({ qty: "2000000", notional: "1.9200", side: "buy" });
    expect(parseLbankFills(answer([trade("sell", { isBuyer: false })]), "ghd_usdt")[0].side).toBe("sell");
  });
  it("does not call an accepted or cancelled order a fill", () => {
    expect(() => parseLbankFills({ result: true, data: { order_id: "accepted" } }, "ghd_usdt")).toThrow();
    expect(parseLbankFills(answer([]), "ghd_usdt")).toEqual([]);
    expect(() => parseLbankFills({ result: false, error_code: 10007 }, "ghd_usdt")).toThrow();
  });
  it("rejects invalid side, amounts and mismatched symbols rather than making up volume", () => {
    for (const extra of [{ isBuyer: null }, { qty: 0 }, { quoteQty: "NaN" }, { symbol: "btc_usdt" }, { orderId: "" }, { time: null }]) {
      expect(() => parseLbankFills(answer([trade("x", extra)]), "ghd_usdt")).toThrow();
    }
  });
  it("uses documented UTC+8 dates", () => {
    expect(lbankHistoryDate(now)).toBe("2026-12-26 19:00:00");
  });
  it("paginates, deduplicates overlapping fills and only calls a read-only endpoint", async () => {
    const calls = [];
    const batch = Array.from({ length: 100 }, (_, i) => trade(`fill-${i}`));
    const lb = exchange(async (path, _k, _s, body) => { calls.push({ path, body }); return calls.length === 1 ? answer(batch) : answer([batch[99], trade("extra")]); });
    const rows = await readLbankFills(lb, cfg, "ghd_usdt", 24, now);
    expect(rows).toHaveLength(101);
    expect(calls.map(c => c.path)).toEqual(Array(2).fill("/v2/supplement/transaction_history.do"));
    expect(calls[1].body.fromId).toBe("fill-99");
    expect(calls[0].body.startTime).toBe("2026-12-25 19:00:00");
  });
  it("reports failure for stuck pagination and truncated reads, not a successful partial total", async () => {
    const batch = Array.from({ length: 100 }, (_, i) => trade(String(i)));
    await expect(readLbankFills(exchange(async () => answer(batch)), cfg, "ghd_usdt", 24, now)).rejects.toThrow("did not advance");
    let i = 0;
    await expect(readLbankFills(exchange(async () => answer(batch.map(t => ({ ...t, id: `${i++}` })))), cfg, "ghd_usdt", 24, now)).rejects.toThrow("refresh limit");
  });
  it("filters trades outside the requested interval", async () => {
    const rows = await readLbankFills(exchange(async () => answer([trade("recent"), trade("old", { time: now - 25 * 3600000 }), trade("future", { time: now + 1000 })])), cfg, "ghd_usdt", 24, now);
    expect(rows.map(r => r.trade_id)).toEqual(["recent"]);
  });
  it("keeps order identities scoped and unique; does not write configuration", async () => {
    const calls = [];
    const db = { from: table => ({ upsert: async (rows, options) => { calls.push({ table, rows, options }); return {}; } }) };
    const o = { id: "own", s: "ghd_usdt", t: "buy", at: now };
    await registerBotOrders(db, scope, [o, o]);
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("project_bot_orders");
    expect(calls[0].rows).toEqual([{ ...scope, symbol: "ghd_usdt", order_id: "own", side: "buy", placed_at: new Date(now).toISOString() }]);
    expect(calls[0].options.ignoreDuplicates).toBe(true);
  });
  it("excludes manual and other-account orders and persists each exchange fill only once", async () => {
    const writes = [], matches = [], stored = new Map();
    const db = { from: table => ({
      upsert: async rows => { writes.push(table); for (const r of rows) if (table === "project_bot_fills") stored.set(r.trade_id, r); return {}; },
      select: () => ({ match: filter => { matches.push(filter); return { in: async () => ({ data: [{ order_id: "bot-order", side: "buy" }] }) }; } }),
    }), rpc: async (_fn, args) => { expect(args).toEqual({ _project_id: scope.project_id, _account_id: scope.account_id, _hours: 24 }); return { data: [{ qty: 2000000, notional: 1.92 }] }; } };
    const lb = exchange(async () => answer([trade(), trade("manual", { orderId: "manual-order" })]));
    for (let i = 0; i < 2; i++) await confirmedBotVolume(db, lb, scope, cfg, [], 24);
    expect([...stored.keys()]).toEqual(["fill-one"]);
    expect(matches).toEqual(Array(2).fill({ ...scope, symbol: "ghd_usdt" }));
    expect(writes).toEqual(Array(2).fill("project_bot_fills"));
  });
  it("does not return cached totals after a failed exchange read", async () => {
    const db = { rpc: () => { throw Error("must not return totals"); } };
    await expect(confirmedBotVolume(db, exchange(async () => ({ result: false })), scope, cfg, [], 24)).rejects.toThrow("could not return");
  });
});