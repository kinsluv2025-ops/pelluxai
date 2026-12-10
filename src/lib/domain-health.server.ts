import { gradeDns, gradeRouting, gradeWorkerResponse, isCloudflareAccess, type HealthCheck } from "./domain-health";
import { inspectDomainDns, pelluxDnsRecords } from "./project-domain-dns.server";

async function doh(name: string, type: string): Promise<string[]> {
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("DNS lookup unavailable");
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    const code = type === "A" ? 1 : 2;
    return (j.Answer ?? []).filter((x) => x.type === code).map((x) => x.data.replace(/\.$/, ""));
  } catch { return []; }
}

export async function checkDomain(host: string, expectedProjectId?: string): Promise<{ host: string; checks: HealthCheck[] }> {
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) || host.length > 253 || /\.(local|internal|localhost)$/.test(host)) throw new Error("Invalid public domain");
  const [a, ns] = await Promise.all([doh(host, "A"), doh(host, "NS")]);
  const checks: HealthCheck[] = [gradeDns(a, ns)];
  if (expectedProjectId) {
    const dns = await inspectDomainDns(host, pelluxDnsRecords(host, expectedProjectId));
    checks[0] = { name: "DNS", level: dns.available ? dns.verified ? "ok" : "fail" : "warn", detail: dns.message };
  }
  // Never probe private destinations or follow redirects to arbitrary hosts.
  const publicAddresses = a.length > 0 && a.every(address => {
    const octets = address.split(".").map(Number);
    const [first = 0, second = 0] = octets;
    return octets.length === 4 && octets.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && first > 0 && first < 224 && ![10, 127].includes(first) && !(first === 169 && second === 254) && !(first === 172 && second >= 16 && second <= 31) && !(first === 192 && second === 168) && !(first === 100 && second >= 64 && second <= 127) && !(first === 198 && [18, 19].includes(second));
  });
  if (!publicAddresses) {
    for (const name of ["SSL", "Worker response", "Cloudflare Access"] as const) checks.push({ name, level: "warn", detail: "Not checked: public DNS is unavailable or points to a private address" });
    return { host, checks };
  }
  try {
    let target = `https://${host}/`;
    const signal = AbortSignal.timeout(10000);
    let res = await fetch(target, { method: "HEAD", redirect: "manual", signal, headers: { "cache-control": "no-cache" } });
    // HEAD avoids counting diagnostic requests as visitor page loads.
    let access = false;
    for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop++) {
      const location = res.headers.get("location");
      if (!location) break;
      const next = new URL(location, target);
      access = isCloudflareAccess(next.href);
      if (access || next.protocol !== "https:" || next.hostname !== host || next.port || next.username || next.password) {
        target = next.href;
        break;
      }
      target = next.href;
      res = await fetch(target, { method: "HEAD", redirect: "manual", signal, headers: { "cache-control": "no-cache" } });
    }
    const body = "";
    checks.push({ name: "SSL", level: "ok", detail: "Valid HTTPS certificate" });
    checks.push({ name: "Cloudflare Access", level: access ? "fail" : "ok", detail: access ? "Unexpected Cloudflare Access sign-in redirect blocks public visitors" : "No Cloudflare Access redirect detected" });
    checks.push(gradeRouting(res.status, target, host, Boolean(res.headers.get("x-pellux-project-id")) || host === "pelluxai.com"));
    checks.push(gradeWorkerResponse(res.status, body, res.headers.get("x-pellux-project-id"), expectedProjectId));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "connection failed";
    checks.push({ name: "SSL", level: "fail", detail: `HTTPS failed: ${msg.slice(0, 160)}` });
    checks.push({ name: "Routing", level: "fail", detail: "Not reachable over HTTPS" });
    checks.push({ name: "Worker response", level: "warn", detail: "Not checked: HTTPS connection failed" });
    checks.push({ name: "Cloudflare Access", level: "warn", detail: "Not checked: HTTPS connection failed" });
  }
  return { host, checks };
}
