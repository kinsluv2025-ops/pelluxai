import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { GHD_PREVIEW_CLIENT } from "./ghd-preview-demo";
describe("ghdtrading local-only demo", () => {
  it("opens pages with a local identity and persists configuration without network access", async () => {
    const values = new Map();
    const context = { localStorage: { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) }, queueMicrotask };
    const client = runInNewContext(GHD_PREVIEW_CLIENT.replace("export const supabase=", "const supabase=") + "\nsupabase", context);
    expect((await client.auth.getSession()).data.session.user.id).toBe("preview-demo");
    await client.from("bot_config").upsert({ config_key: "symbol", config_value: "btc_usdt" });
    const reloaded = runInNewContext(GHD_PREVIEW_CLIENT.replace("export const supabase=", "const supabase=") + "\nsupabase", { ...context });
    expect((await reloaded.from("bot_config").select()).data.find((r) => r.config_key === "symbol").config_value).toBe("btc_usdt");
    expect((await client.functions.invoke("bot-tick")).data.results[0].skipped).toBe("Demo preview — no live orders placed");
  });
});