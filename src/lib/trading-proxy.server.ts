import { parseProxy } from "./proxy-fetch.server";
import { proxyFromConfig } from "./lbank.server";

export const PROXY_KEYS = new Set(["node_proxy", "proxy_ip", "proxy_enabled"]);

/** Safe status only: saved authentication never returns to the browser. */
export function tradingProxyStatus(cfg: Record<string, string | undefined>) {
  try {
    const p = proxyFromConfig(cfg);
    return { enabled: !!p, configured: !!(cfg["proxy_ip"] || cfg["node_proxy"]), address: p ? `${p.host}:${p.port}` : null, valid: true };
  } catch {
    return { enabled: cfg["proxy_enabled"] === "true", configured: true, address: null, valid: false };
  }
}

export function prepareTradingProxy(cfg: Record<string, string | undefined>, enabled: boolean, address: string) {
  if (cfg["is_running"] === "true") throw new Error("Stop the bot before changing its proxy.");
  if (!enabled) return { proxy_enabled: "false", proxy_ip: "", node_proxy: "" };
  const raw = address.trim() || cfg["proxy_ip"] || cfg["node_proxy"] || "";
  const p = parseProxy(raw);
  // Static public IPv4 endpoints only: no DNS rebinding or private sockets.
  if (!p || !/^\d+\.\d+\.\d+\.\d+$/.test(p.host) || /\s/.test(raw) || !raw.startsWith("http://")) {
    throw new Error("Enter a full HTTP proxy address with a public IPv4 address and port.");
  }
  const u = new URL(raw);
  if (u.pathname !== "/" || u.search || u.hash) throw new Error("Proxy addresses cannot contain a path, query or fragment.");
  if (/[\r\n]/.test(`${p.user ?? ""}${p.pass ?? ""}`)) throw new Error("Invalid proxy credentials.");
  return { proxy_enabled: "true", proxy_ip: raw, node_proxy: "" };
}