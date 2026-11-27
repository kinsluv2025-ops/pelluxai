import { parseProxy, proxyRequest } from "./proxy-fetch.server";

/**
 * Calls the Namecheap API, through the saved proxy (e.g. Webshare) when one is set,
 * so requests leave from the proxy's fixed IP that is whitelisted at Namecheap.
 */
export async function namecheapFetch(v: Record<string, string | undefined>, url: string, init: { method?: string; body?: string } = {}, timeoutMs = 15000): Promise<string> {
  const raw = v["PROXY"]?.trim();
  if (raw) {
    const proxy = parseProxy(raw);
    if (!proxy) throw new Error("The saved proxy address is not valid. Use host:port:user:pass from Webshare.");
    const headers: Record<string, string> = init.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {};
    const r = await proxyRequest(proxy, url, { ...init, headers }, timeoutMs);
    return r.text;
  }
  const res = await fetch(url, { method: init.method ?? "GET", ...(init.body ? { body: init.body, headers: { "Content-Type": "application/x-www-form-urlencoded" } } : {}), signal: AbortSignal.timeout(timeoutMs) });
  return await res.text();
}
