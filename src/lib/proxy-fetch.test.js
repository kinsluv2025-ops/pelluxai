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

// A dropped tunnel is retried because nothing reached LBank; a drop after the tunnel opened is never
// retried, because an order may already have been sent and must not be placed twice.
const fakeProxy = async (onConnect) => {
  const net = await import("node:net");
  let hits = 0;
  const srv = net.createServer((s) => { hits++; s.on("error", () => {}); onConnect(s); });
  await new Promise((res) => srv.listen(0, "127.0.0.1", res));
  return { cfg: { host: "127.0.0.1", port: srv.address().port, user: "u", pass: "p" }, hits: () => hits, close: () => srv.close() };
};

test("a proxy that hangs up before the tunnel opens is tried three times, then named clearly", async () => {
  const { proxyRequest } = await import("./proxy-fetch.server");
  const p = await fakeProxy((s) => s.destroy());
  await expect(proxyRequest(p.cfg, "https://api.lbkex.com/v2/timestamp.do")).rejects.toThrow("proxy closed the connection before opening the tunnel (tried 3 times)");
  expect(p.hits()).toBe(3);
  p.close();
});

test("a drop after the tunnel opened is reported as such and never sent again", async () => {
  const { proxyRequest } = await import("./proxy-fetch.server");
  const p = await fakeProxy((s) => s.once("data", () => { s.write("HTTP/1.1 200 OK\r\n\r\n"); setTimeout(() => s.destroy(), 30); }));
  await expect(proxyRequest(p.cfg, "https://api.lbkex.com/v2/timestamp.do")).rejects.toThrow();
  expect(p.hits()).toBe(1);
  p.close();
});
