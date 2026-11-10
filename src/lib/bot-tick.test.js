import { describe, expect, it } from "vitest";
import { quotePrices, runTick } from "./bot-tick.server.ts";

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
});
