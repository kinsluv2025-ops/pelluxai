/** Client-safe grading for the Admin domain health check. */
export const HOSTING_IP = "185.158.133.1";
export type Level = "ok" | "warn" | "fail";
export type HealthCheck = { name: "DNS" | "SSL" | "Routing"; level: Level; detail: string };

export function gradeDns(a: string[], ns: string[]): HealthCheck {
  if (!a.length) return { name: "DNS", level: "fail", detail: `No A record. Nameservers: ${ns.join(", ") || "none"}` };
  if (a.includes(HOSTING_IP)) return { name: "DNS", level: "ok", detail: `A → ${a.join(", ")} · NS ${ns.join(", ")}` };
  return { name: "DNS", level: "fail", detail: `A → ${a.join(", ")} (expected ${HOSTING_IP}) · NS ${ns.join(", ")}` };
}

export function gradeRouting(status: number, finalUrl: string, host: string, isPellux: boolean): HealthCheck {
  if (status === 421 || status === 403) return { name: "Routing", level: "fail", detail: `HTTP ${status}: hosting edge doesn't recognise ${host} yet` };
  if (status >= 500) return { name: "Routing", level: "fail", detail: `HTTP ${status}: server error` };
  let finalHost = host;
  try { finalHost = new URL(finalUrl).hostname; } catch { /* keep host */ }
  const sameSite = finalHost === host || finalHost === `www.${host}` || `www.${finalHost}` === host;
  if (!sameSite) return { name: "Routing", level: "fail", detail: `Redirects away to ${finalHost}` };
  if (status >= 400) return { name: "Routing", level: "warn", detail: `HTTP ${status}` };
  return isPellux
    ? { name: "Routing", level: "ok", detail: `HTTP ${status}, served by Pellux` }
    : { name: "Routing", level: "warn", detail: `HTTP ${status}, but page doesn't look like Pellux hosting` };
}
