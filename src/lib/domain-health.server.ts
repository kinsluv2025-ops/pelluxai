import { gradeDns, gradeRouting, type HealthCheck } from "./domain-health";

async function doh(name: string, type: string): Promise<string[]> {
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: "application/dns-json" } });
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    const code = type === "A" ? 1 : 2;
    return (j.Answer ?? []).filter((x) => x.type === code).map((x) => x.data.replace(/\.$/, ""));
  } catch { return []; }
}

export async function checkDomain(host: string): Promise<{ host: string; checks: HealthCheck[] }> {
  const [a, ns] = await Promise.all([doh(host, "A"), doh(host, "NS")]);
  const checks: HealthCheck[] = [gradeDns(a, ns)];
  try {
    const res = await fetch(`https://${host}/`, { redirect: "follow", signal: AbortSignal.timeout(10000) });
    const body = (await res.text()).slice(0, 200000);
    checks.push({ name: "SSL", level: "ok", detail: "Valid HTTPS certificate" });
    checks.push(gradeRouting(res.status, res.url || `https://${host}/`, host, /pellux/i.test(body)));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "connection failed";
    checks.push({ name: "SSL", level: "fail", detail: `HTTPS failed: ${msg.slice(0, 160)}` });
    checks.push({ name: "Routing", level: "fail", detail: "Not reachable over HTTPS" });
  }
  return { host, checks };
}
