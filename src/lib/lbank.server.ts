import { createHash, createHmac } from "node:crypto";
import { parseProxy, proxyRequest, type ProxyConfig } from "@/lib/proxy-fetch.server";

export const LBANK_BASE = "https://api.lbkex.com";
/** LBank's other official address. It speaks TLS 1.3, which the proxied connection needs; api.lbkex.com does not. */
export const LBANK_PROXY_BASE = "https://api.lbank.info";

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
  if (cfg["proxy_enabled"] !== "true") return null;
  if (!cfg["proxy_ip"]?.trim()) throw new Error("The enabled proxy has no saved address.");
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
    const r = await proxyRequest(proxy, `${LBANK_PROXY_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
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

const lbOk = (r: any) => r?.result === true || r?.result === "true";

/** Order id LBank returns for a newly placed order, or "" when it gave none. */
export function lbankOrderId(r: any): string {
  return String(r?.order_id ?? r?.data?.order_id ?? r?.data?.orderId ?? r?.orderId ?? "");
}

/**
 * Ids of the account's unfilled orders for one pair. `complete` is false when the first page was full,
 * so an order missing from the list cannot be assumed closed. Null when LBank could not be read.
 */
export async function lbankOpenOrders(apiKey: string, secretKey: string, symbol: string, proxy: ProxyConfig | null = null): Promise<{ ids: Set<string>; complete: boolean } | null> {
  try {
    const r = await lbankSignedPost("/v2/orders_info_no_deal.do", apiKey, secretKey, { symbol, current_page: "1", page_length: "100" }, proxy);
    if (!lbOk(r)) return null;
    let list = r?.orders ?? r?.data?.orders ?? r?.data ?? [];
    // A successful answer with no order list (for example only a total) means nothing is open.
    if (!Array.isArray(list)) list = list && typeof list === "object" && !Number(list.total) ? [] : null;
    if (!Array.isArray(list)) return null;
    const ids = new Set<string>();
    for (const o of list) {
      const id = String(o?.order_id ?? o?.orderId ?? o?.id ?? "");
      if (id) ids.add(id);
    }
    return { ids, complete: list.length < 100 };
  } catch {
    return null;
  }
}

export async function lbankCancelOrder(apiKey: string, secretKey: string, symbol: string, orderId: string, proxy: ProxyConfig | null = null): Promise<boolean> {
  try {
    return lbOk(await lbankSignedPost("/v2/cancel_order.do", apiKey, secretKey, { symbol, order_id: orderId }, proxy));
  } catch {
    return false;
  }
}

/** Recent one-minute candles, oldest first: [time, open, high, low, close, volume]. Null when unavailable. */
export async function lbankKlines(symbol: string, size: number): Promise<number[][] | null> {
  try {
    const n = Math.max(2, Math.min(500, Math.floor(size)));
    const since = Math.floor(Date.now() / 1000) - n * 60;
    const res = await fetch(`${LBANK_BASE}/v2/kline.do?symbol=${encodeURIComponent(symbol)}&size=${n}&type=minute1&time=${since}`, { signal: AbortSignal.timeout(8_000) });
    const j: any = await res.json();
    if (!Array.isArray(j?.data)) return null;
    return j.data.map((row: unknown[]) => row.map((v) => Number(v)));
  } catch {
    return null;
  }
}

/** Best levels of the public order book as LBank prints them, [price, quantity], nearest the market first. Null when unreadable. */
export async function lbankDepth(symbol: string, size = 5): Promise<{ asks: [string, string][]; bids: [string, string][] } | null> {
  try {
    const res = await fetch(`${LBANK_BASE}/v2/depth.do?symbol=${encodeURIComponent(symbol)}&size=${Math.max(1, Math.min(50, Math.floor(size)))}`, { signal: AbortSignal.timeout(8_000) });
    const j: any = await res.json();
    if (!lbOk(j) || !Array.isArray(j?.data?.asks) || !Array.isArray(j?.data?.bids)) return null;
    const levels = (rows: unknown[]): [string, string][] | null => {
      const out: [string, string][] = [];
      for (const r of rows) {
        if (!Array.isArray(r) || !(Number(r[0]) > 0) || !(Number(r[1]) > 0)) return null;
        out.push([String(r[0]), String(r[1])]);
      }
      return out;
    };
    const asks = levels(j.data.asks), bids = levels(j.data.bids);
    if (!asks || !bids) return null;
    asks.sort((a, b) => Number(a[0]) - Number(b[0]));
    bids.sort((a, b) => Number(b[0]) - Number(a[0]));
    return { asks, bids };
  } catch {
    return null;
  }
}

/**
 * Prices of every unfilled order the account has on one pair, by side, hand-placed ones included.
 * Null unless the whole list was read and every order showed its side and price, so callers can fail closed.
 */
export async function lbankOpenOrderPrices(apiKey: string, secretKey: string, symbol: string, proxy: ProxyConfig | null = null): Promise<{ buy: number[]; sell: number[] } | null> {
  try {
    const out = { buy: [] as number[], sell: [] as number[] };
    const seen = new Set<string>();
    for (let page = 1; page <= 10; page++) {
      const r = await lbankSignedPost("/v2/orders_info_no_deal.do", apiKey, secretKey, { symbol, current_page: String(page), page_length: "100" }, proxy);
      if (!lbOk(r)) return null;
      let list = r?.orders ?? r?.data?.orders ?? r?.data ?? [];
      if (!Array.isArray(list)) list = list && typeof list === "object" && !Number(list.total) ? [] : null;
      if (!Array.isArray(list)) return null;
      let fresh = 0;
      for (const o of list) {
        const id = String(o?.order_id ?? o?.orderId ?? o?.id ?? "");
        const type = String(o?.type ?? "").toLowerCase();
        const side = type.startsWith("buy") ? "buy" : type.startsWith("sell") ? "sell" : null;
        const price = Number(o?.price);
        if (!id || !side || !(price > 0)) return null;
        if (seen.has(id)) continue;
        seen.add(id); fresh++;
        out[side].push(price);
      }
      if (list.length < 100) return out;
      // A full page that repeats what was already read means LBank ignored the page number.
      if (!fresh) return null;
    }
    return null;
  } catch {
    return null;
  }
}
