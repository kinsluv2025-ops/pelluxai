import { expect, test } from "bun:test";
import { prepareTradingProxy, tradingProxyStatus } from "./trading-proxy.server";
import { proxyFromConfig } from "./lbank.server";

const address = "http://sample:fictional-password@46.203.30.107:6108/";
test("saved Webshare proxy reaches the signed runner without returning credentials", () => {
  const cfg = prepareTradingProxy({}, true, address);
  expect(proxyFromConfig(cfg)).toEqual({ host: "46.203.30.107", port: 6108, user: "sample", pass: "fictional-password" });
  expect(tradingProxyStatus(cfg)).toEqual({ enabled: true, configured: true, address: "46.203.30.107:6108", valid: true });
  expect(JSON.stringify(tradingProxyStatus(cfg))).not.toContain("fictional-password");
});
test("blank editing retains saved credentials and disabling clears both legacy and current proxy", () => {
  expect(prepareTradingProxy({ proxy_ip: address }, true, "").proxy_ip).toBe(address);
  expect(proxyFromConfig(prepareTradingProxy({ node_proxy: address }, false, ""))).toBeNull();
});
test("proxy editing cannot change an active bot", () => {
  expect(() => prepareTradingProxy({ is_running: "true" }, true, address)).toThrow("Stop the bot");
});
test("enabled missing proxy fails closed instead of direct trading", () => {
  expect(() => proxyFromConfig({ proxy_enabled: "true" })).toThrow();
  expect(tradingProxyStatus({ proxy_enabled: "true" }).valid).toBe(false);
});
test("static proxy rejects private addresses, DNS hosts, paths and injected credentials", () => {
  for (const a of ["http://u:p@127.0.0.1:80", "http://u:p@10.0.0.1:80", "http://u:p@proxy.example:80", "http://u:p@46.203.30.107:6108/path", "http://u:%0d%0a@46.203.30.107:6108", "https://u:p@46.203.30.107:6108", "46.203.30.107"]) {
    expect(() => prepareTradingProxy({}, true, a)).toThrow();
  }
});