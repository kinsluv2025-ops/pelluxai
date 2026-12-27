import { afterEach, describe, expect, it, vi } from "vitest";
import { lbankDepth, lbankOpenOrderPrices } from "./lbank.server.ts";
afterEach(() => vi.unstubAllGlobals());
const answer = (data) => ({ json: async () => data });
const order = (id, type = "buy", price = "1") => ({ order_id: String(id), type, price });

describe("active trading reads all account open-order prices", () => {
  it("reads another page after a full page so hand-placed orders cannot be missed", async () => {
    const pages = [Array.from({ length: 100 }, (_, i) => order(i)), [order(100, "sell", "2")]];
    const bodies = [];
    vi.stubGlobal("fetch", async (_url, req) => { bodies.push(new URLSearchParams(req.body)); return answer({ result: true, data: { orders: pages.shift() } }); });
    const result = await lbankOpenOrderPrices("fake", "fake", "ghd_usdt");
    expect(result.buy).toHaveLength(100); expect(result.sell).toEqual([2]);
    expect(bodies.map((p) => p.get("current_page"))).toEqual(["1", "2"]);
  });
  it("fails closed when a full page repeats instead of advancing", async () => {
    const list = Array.from({ length: 100 }, (_, i) => order(i));
    vi.stubGlobal("fetch", async () => answer({ result: true, orders: list }));
    expect(await lbankOpenOrderPrices("fake", "fake", "ghd_usdt")).toBeNull();
  });
  it("fails closed on unreadable side, price, rejected reply or network failure", async () => {
    for (const data of [{ result: true, orders: [{ order_id: "1", price: "1" }] }, { result: true, orders: [order(1, "sell", "no")] }, { result: false, orders: [] }, { result: true, data: { total: 10 } }, { result: true }]) {
      vi.stubGlobal("fetch", async () => answer(data));
      expect(await lbankOpenOrderPrices("fake", "fake", "ghd_usdt")).toBeNull();
    }
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    expect(await lbankOpenOrderPrices("fake", "fake", "ghd_usdt")).toBeNull();
  });
  it("accepts a complete empty account list", async () => {
    vi.stubGlobal("fetch", async () => answer({ result: true, data: { orders: [] } }));
    expect(await lbankOpenOrderPrices("fake", "fake", "ghd_usdt")).toEqual({ buy: [], sell: [] });
  });
});
describe("active trading reads the nearest public depth level", () => {
  it("sorts both sides so an IOC cannot walk beyond the single nearest level", async () => {
    vi.stubGlobal("fetch", async () => answer({ result: true, data: { asks: [["2", "4"], ["1", "3"]], bids: [["0.8", "5"], ["0.9", "3"]] } }));
    expect(await lbankDepth("ghd_usdt")).toEqual({ asks: [["1", "3"], ["2", "4"]], bids: [["0.9", "3"], ["0.8", "5"]] });
  });
  it("fails closed on nonnumeric depth values or a refused response", async () => {
    for (const data of [{ result: true, data: { asks: [["no", "3"]], bids: [] } }, { result: false, data: { asks: [], bids: [] } }]) {
      vi.stubGlobal("fetch", async () => answer(data));
      expect(await lbankDepth("ghd_usdt")).toBeNull();
    }
  });
});
