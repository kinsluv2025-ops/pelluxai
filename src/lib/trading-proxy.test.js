import { expect, test } from "bun:test";
import { prepareTradingProxy, proxyFieldsToAddress, tradingProxyStatus } from "./trading-proxy.server";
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
test("rotation replaces only proxy settings and retains LBank keys and stopped state", () => {
  const original = { proxy_enabled: "true", proxy_ip: address, node_proxy: address, lbank_api_key: "sample-key", lbank_secret_key: "sample-secret", is_running: "false", qty: "100" };
  const replacement = "http://replacement:new-fictional-password@46.203.30.108:6108/";
  const patch = prepareTradingProxy(original, true, replacement);
  expect(Object.keys(patch).sort()).toEqual(["node_proxy", "proxy_enabled", "proxy_ip"]);
  const updated = { ...original, ...patch };
  expect(updated.lbank_api_key).toBe(original.lbank_api_key);
  expect(updated.lbank_secret_key).toBe(original.lbank_secret_key);
  expect(updated.is_running).toBe("false");
  expect(updated.qty).toBe("100");
  expect(updated.proxy_ip).toBe(replacement);
  expect(updated.node_proxy).toBe("");
  expect(tradingProxyStatus(updated).address).toBe("46.203.30.108:6108");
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
test("separate Webshare fields build the same stored proxy as a pasted full address", () => {
  const fields = { host: "46.203.30.107", port: "6108", user: "sample", pass: "fictional-password" };
  expect(proxyFieldsToAddress(fields)).toBe(address);
  expect(proxyFromConfig(prepareTradingProxy({}, true, fields))).toEqual({ host: "46.203.30.107", port: 6108, user: "sample", pass: "fictional-password" });
});
test("separate fields keep saved credentials when left blank and never touch LBank keys", () => {
  const original = { proxy_enabled: "true", proxy_ip: address, node_proxy: "", lbank_api_key: "sample-key", lbank_secret_key: "sample-secret", is_running: "false" };
  const patch = prepareTradingProxy(original, true, { host: "", port: "", user: "", pass: "" });
  expect(Object.keys(patch).sort()).toEqual(["node_proxy", "proxy_enabled", "proxy_ip"]);
  expect(patch.proxy_ip).toBe(address);
  expect(proxyFromConfig({ ...original, ...patch }).pass).toBe("fictional-password");
});
test("separate fields reject a non-numeric port, a missing host and credential injection", () => {
  expect(() => proxyFieldsToAddress({ host: "46.203.30.107", port: "61o8" })).toThrow("port");
  expect(() => proxyFieldsToAddress({ host: "", port: "6108" })).toThrow("host");
  expect(() => prepareTradingProxy({}, true, { host: "46.203.30.107", port: "6108", user: "u", pass: "p\r\nX-Evil: 1" })).toThrow();
});
test("special characters in Webshare credentials survive the stored address round trip", () => {
  const fields = { host: "46.203.30.107", port: "6108", user: "user name", pass: "p@ss:w/rd#1" };
  const cfg = prepareTradingProxy({}, true, fields);
  expect(proxyFromConfig(cfg)).toEqual({ host: "46.203.30.107", port: 6108, user: "user name", pass: "p@ss:w/rd#1" });
  expect(JSON.stringify(tradingProxyStatus(cfg))).not.toContain("p@ss:w/rd#1");
});