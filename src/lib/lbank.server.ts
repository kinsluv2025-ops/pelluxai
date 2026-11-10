import { createHash, createHmac } from "node:crypto";
import { parseProxy, proxyRequest, type ProxyConfig } from "@/lib/proxy-fetch.server";

export const LBANK_BASE = "https://api.lbkex.com";

const md5Upper = (s: string) => createHash("md5").update(s).digest("hex").toUpperCase();

/** LBank v2 signature: HMAC-SHA256(secret, MD5(sorted query)). Verified live against user_info.do. */
export function lbankSign(params: Record<string, string>, secretKey: string) {
  const qs = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  return createHmac("sha256", secretKey).update(md5Upper(qs)).digest("hex");
}

function echostr(len = 35) {
  const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => c[b % c.length]).join("");
}

/** Proxy from a project's saved settings, or null for a direct connection. Throws if enabled but incomplete. */
export function proxyFromConfig(cfg: Record<string, string | undefined>) {
  // Admin's "Custom Node Proxy" box: use it when it is a full proxy address (bare IPs mean direct).
  const node = cfg["node_proxy"]?.trim();
  if (cfg["proxy_enabled"] !== "true" && node) return parseProxy(node);
  if (cfg["proxy_enabled"] !== "true" || !cfg["proxy_ip"]?.trim()) return null;
  const p = parseProxy(cfg["proxy_ip"]);
  if (!p) throw new Error("Proxy needs the full address, e.g. http://username:password@host:port");
  return p;
}

export async function lbankSignedPost(path: string, apiKey: string, secretKey: string, biz: Record<string, string> = {}, proxy: ProxyConfig | null = null) {
  const base: Record<string, string> = {
    api_key: apiKey,
    signature_method: "HmacSHA256",
    timestamp: Date.now().toString(),
    echostr: echostr(),
    ...biz,
  };
  const body = new URLSearchParams({ ...base, sign: lbankSign(base, secretKey) }).toString();
  if (proxy) {
    const r = await proxyRequest(proxy, `${LBANK_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    try { return JSON.parse(r.text) as any; } catch { return { error_code: r.status } as any; }
  }
  const res = await fetch(`${LBANK_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  return (await res.json().catch(() => ({ error_code: res.status }))) as any;
}

export async function lbankPrice(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(`${LBANK_BASE}/v2/ticker.do?symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(8_000) });
    const j: any = await res.json();
    const p = Number(j?.data?.[0]?.ticker?.latest);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}
