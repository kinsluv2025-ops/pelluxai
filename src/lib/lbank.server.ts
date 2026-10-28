import { createHash, createHmac } from "node:crypto";

export const LBANK_BASE = "https://api.lbkex.com";

const md5Upper = (s: string) => createHash("md5").update(s).digest("hex").toUpperCase();

/** LBank v2 signature: HMAC-SHA256(MD5(secret), MD5(sorted query)). */
export function lbankSign(params: Record<string, string>, secretKey: string) {
  const qs = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&");
  return createHmac("sha256", md5Upper(secretKey)).update(md5Upper(qs)).digest("hex");
}

function echostr(len = 35) {
  const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => c[b % c.length]).join("");
}

export async function lbankSignedPost(path: string, apiKey: string, secretKey: string, biz: Record<string, string> = {}) {
  const base: Record<string, string> = {
    api_key: apiKey,
    signature_method: "HmacSHA256",
    timestamp: Date.now().toString(),
    echostr: echostr(),
    ...biz,
  };
  const body = new URLSearchParams({ ...base, sign: lbankSign(base, secretKey) }).toString();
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
