/** Client-safe grading for the Admin domain health check. */
export const HOSTING_IP = "185.158.133.1";
export type Level = "ok" | "warn" | "fail";
export type HealthCheck = { name: "DNS" | "SSL" | "Routing"; level: Level; detail: string };

export type DomainHealthResult = { host: string; checks: HealthCheck[] };

export function suggestedDomainFix(check: HealthCheck): string {
  if (check.name === "DNS") return `At your active DNS provider, set the root (@) and www A records to ${HOSTING_IP}. Remove conflicting parking/ALIAS records and confirm the registrar uses that provider's nameservers.`;
  if (check.name === "SSL") return "Confirm DNS points to Pellux, then check the domain's certificate and validation records in Cloudflare Custom Hostnames. Verify the fallback origin is active and wait for the certificate to become active; do not disable HTTPS verification.";
  if (/Redirects away/.test(check.detail)) return "Remove domain parking and forwarding at your registrar. Confirm the domain is assigned to the correct published Pellux project and not redirected to another site's primary domain.";
  if (/HTTP 5\d\d/.test(check.detail)) return "Check that the Pellux site and published project load directly, then check the fallback origin and hosting service for an outage. Retry the health check after service is restored.";
  return "Confirm the project is published and this domain is saved to it. Check Cloudflare Custom Hostnames is active with a verified fallback origin, then rerun the health check.";
}

export function domainFailures(result: DomainHealthResult) {
  return result.checks.filter((check) => check.level === "fail").map((check) => ({ name: check.name, detail: check.detail, fix: suggestedDomainFix(check) }));
}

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
