import { parseProxy } from "./proxy-fetch.server";
import { proxyFromConfig } from "./lbank.server";

export const PROXY_KEYS = new Set(["node_proxy", "proxy_ip", "proxy_enabled"]);

/** Webshare shows host, port, username and password separately; accept that shape too. */
export const PROXY_FIELD_KEYS = new Set(["proxy_host", "proxy_port", "proxy_user", "proxy_pass"]);

export type ProxyFields = { host?: string | null | undefined; port?: string | null | undefined; user?: string | null | undefined; pass?: string | null | undefined };

/** Build the stored proxy address from Webshare's separate fields. Blank host and port keep the saved proxy. */
export function proxyFieldsToAddress(fields: ProxyFields): string {
  const host = String(fields.host ?? "").trim();
  const port = String(fields.port ?? "").trim();
  if (!host && !port) return "";
  if (!host) throw new Error("Enter your Webshare proxy host.");
  if (!/^\d+$/.test(port)) throw new Error("Enter your Webshare proxy port as numbers only.");
  const user = String(fields.user ?? "").trim();
  const pass = String(fields.pass ?? "");
  if (/[\r\n]/.test(`${user}${pass}`)) throw new Error("Invalid proxy credentials.");
  const auth = user ? `${encodeURIComponent(user)}:${encodeURIComponent(pass)}@` : "";
  return `http://${auth}${host}:${port}/`;
}

/** Safe status only: saved authentication never returns to the browser. */
export function tradingProxyStatus(cfg: Record<string, string | undefined>) {
  try {
    const p = proxyFromConfig(cfg);
    return { enabled: !!p, configured: !!(cfg["proxy_ip"] || cfg["node_proxy"]), address: p ? `${p.host}:${p.port}` : null, valid: true };
  } catch {
    return { enabled: cfg["proxy_enabled"] === "true", configured: true, address: null, valid: false };
  }
}

export function prepareTradingProxy(
  cfg: Record<string, string | undefined>,
  enabled: boolean,
  addressOrFields: string | ProxyFields,
) {
  if (cfg["is_running"] === "true") throw new Error("Stop the bot before changing its proxy.");
  if (!enabled) return { proxy_enabled: "false", proxy_ip: "", node_proxy: "" };
  const typed = (typeof addressOrFields === "string" ? addressOrFields : proxyFieldsToAddress(addressOrFields)).trim();
  const raw = typed || cfg["proxy_ip"] || cfg["node_proxy"] || "";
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
