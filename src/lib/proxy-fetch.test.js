import { expect, test } from "bun:test";
import { parseProxy } from "./proxy-fetch.server";
import { proxyFromConfig } from "./lbank.server";

test("parses common proxy formats", () => {
  expect(parseProxy("http://u:p@p.webshare.io:80")).toEqual({ host: "p.webshare.io", port: 80, user: "u", pass: "p" });
  expect(parseProxy("1.2.3.4:6000:u:p")).toEqual({ host: "1.2.3.4", port: 6000, user: "u", pass: "p" });
  expect(parseProxy("46.203.30.107")).toBeNull();
});

test("enabled proxy without port is rejected; disabled proxy means direct", () => {
  expect(() => proxyFromConfig({ proxy_enabled: "true", proxy_ip: "46.203.30.107" })).toThrow();
  expect(proxyFromConfig({ proxy_enabled: "false", proxy_ip: "46.203.30.107" })).toBeNull();
});

test("Admin node_proxy box routes through a full proxy, bare IP stays direct", () => {
  expect(proxyFromConfig({ node_proxy: "http://u:p@p.webshare.io:80" })).toEqual({ host: "p.webshare.io", port: 80, user: "u", pass: "p" });
  expect(proxyFromConfig({ node_proxy: "46.203.30.107" })).toBeNull();
});
