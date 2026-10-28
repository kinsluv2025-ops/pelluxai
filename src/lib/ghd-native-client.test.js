import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { buildGhdNativeClient } from "./ghd-native-client";

function setup() {
  const calls = [];
  const api = { ready: Promise.resolve(), getUser: async () => ({ id: "account-1" }), invoke: async (name, body) => {
    calls.push({ name, body });
    if (body.action === "get-config") return { config: { symbol: "ghd_usdt" } };
    return { ok: true, results: [{ ok: true }] };
  } };
  const source = buildGhdNativeClient("f36f23f3-9d18-4a2f-afd3-97bc311a6938").replace("export const supabase=", "const supabase=");
  const client = runInNewContext(source + "\nsupabase", { window: { PelluxAuth: api } });
  return { client, calls, api };
}
describe("ghdtrading native Pellux connection", () => {
  it.each(["bot-control", "lbank-balance", "bot-tick"])("routes %s through the project SDK", async name => {
    const { client, calls } = setup();
    await client.functions.invoke(name, { body: { health: true } });
    expect(calls[0]).toEqual({ name, body: { health: true } });
  });
  it("makes health probes dry runs instead of live orders", async () => {
    const { client, calls } = setup();
    await client.functions.invoke("bot-tick", { body: { probe: true } });
    expect(calls[0].body).toEqual({ dryRun: true });
  });
  it("saves configuration through Pellux and translates the fractional spread", async () => {
    const { client, calls } = setup();
    await client.from("bot_config").upsert([{ config_key: "spread", config_value: "0.002" }, { config_key: "qty", config_value: "100" }]);
    expect(calls[0]).toEqual({ name: "bot-control", body: { action: "set-config", config: { spread: "0.002", spread_pct: "0.2", qty: "100" } } });
  });
  it("reports skipped ticks as failures rather than claiming a trade succeeded", async () => {
    const { client, api } = setup();
    api.invoke = async () => ({ results: [{ skipped: "missing_api_keys" }] });
    const result = await client.functions.invoke("bot-tick");
    expect(result.error.message).toBe("missing_api_keys");
  });
});