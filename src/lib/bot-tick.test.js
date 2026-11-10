import { describe, expect, it } from "vitest";
import { orderQty, quotePrices, runTick } from "./bot-tick.server.ts";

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
      from: () => ({ insert: async () => ({}) }),
    };
    const lb = {
      lbankPrice: async () => 0.000001,
      lbankSignedPost: async (_p, _k, _s, body) => { orders.push(body); return { result: true }; },
      proxyFromConfig: () => undefined,
    };
    const cfg = { is_running: "true", lbank_api_key: "k", lbank_secret_key: "s", min_order: "2000000", max_order: "2000000" };
    const scope = { project_id: "p", account_id: "a" };
    const [a, b] = await Promise.all([runTick(db, lb, scope, cfg, false), runTick(db, lb, scope, cfg, false)]);
    expect(orders.length).toBe(2); // one buy + one sell, not four
    expect([a, b].filter((r) => r.results[0].skipped === "already_ran_this_minute").length).toBe(1);
  });
});
