/** Client-safe grading for the Admin domain health check. */
export const HOSTING_IPS: string[] = ["104.21.88.86", "172.67.174.83"];
const HOSTING_IP = "104.21.88.86";
export type Level = "ok" | "warn" | "fail";
export type HealthCheck = { name: "DNS" | "SSL" | "Routing" | "Worker response" | "Cloudflare Access"; level: Level; detail: string };

export type DomainHealthResult = { host: string; checks: HealthCheck[] };

export function suggestedDomainFix(check: HealthCheck): string {
  if (/not checked|resolver unavailable|could not finish/i.test(check.detail)) return "Retry when public DNS and HTTPS checks are available. Do not change DNS or access settings based on an incomplete check.";
  if (check.name === "Cloudflare Access") return "Review Cloudflare Zero Trust → Access → Applications for this hostname. Remove unintended sign-in protection only if this website should be public, then check again.";
  if (check.name === "Worker response") return "Confirm the custom-domain Worker forwards X-Custom-Domain to pelluxai.com, deploy its complete code, and publish the latest Pellux AI release. A 200 response alone does not prove your project loaded.";
  if (check.name === "DNS") return `At your active DNS provider, add the root (@) and www CNAME records to fallback.pelluxai.com (use ALIAS at the root if your provider asks). Only if CNAME is impossible, use an A record to ${HOSTING_IP}. Remove conflicting parking/ALIAS records and confirm the registrar uses that provider's nameservers.`;
  if (check.name === "SSL") return "Confirm DNS points to Pellux, then check the domain's certificate and validation records in Cloudflare Custom Hostnames. Verify the fallback origin is active and wait for the certificate to become active; do not disable HTTPS verification.";
  if (/Redirects away/.test(check.detail)) return "Remove domain parking and forwarding at your registrar. Confirm the domain is assigned to the correct published Pellux project and not redirected to another site's primary domain.";
  if (/HTTP 5\d\d/.test(check.detail)) return "Check that the Pellux site and published project load directly, then check the fallback origin and hosting service for an outage. Retry the health check after service is restored.";
  return "Confirm the project is published and this domain is saved to it. Check Cloudflare Custom Hostnames is active with a verified fallback origin, then rerun the health check.";
}

export function isCloudflareAccess(url: string, body = ""): boolean {
  try {
    const target = new URL(url);
    if (target.hostname.endsWith(".cloudflareaccess.com") || /\/cdn-cgi\/access\/(login|authorize)/i.test(target.pathname)) return true;
  } catch { /* body can still identify a sign-in page */ }
  return /cloudflareaccess\.com\/cdn-cgi\/access|<title>[^<]*(?:Cloudflare Access|Sign in[^<]*Cloudflare)/i.test(body);
}

export function gradeWorkerResponse(status: number, body: string, projectHeader: string | null, expectedProjectId?: string): HealthCheck {
  if (status < 200 || status >= 300) return { name: "Worker response", level: "fail", detail: `HTTP ${status}: published page did not load` };
  if (/^\s*Hello World!?\s*$/i.test(body)) return { name: "Worker response", level: "fail", detail: "Default Hello World response; the forwarding code is not deployed" };
  if (expectedProjectId && projectHeader === expectedProjectId) return { name: "Worker response", level: "ok", detail: `HTTP ${status}: correct published project confirmed` };
  if (!expectedProjectId && projectHeader) return { name: "Worker response", level: "ok", detail: `HTTP ${status}: published project response confirmed` };
  if (expectedProjectId && projectHeader) return { name: "Worker response", level: "fail", detail: "A different published project is being served" };
  return { name: "Worker response", level: "warn", detail: `HTTP ${status}: project response not confirmed; publish the latest Pellux AI release and check again` };
}

export function domainFailures(result: DomainHealthResult) {
  return result.checks.filter((check) => check.level === "fail").map((check) => ({ name: check.name, detail: check.detail, fix: suggestedDomainFix(check) }));
}

export function gradeDns(a: string[], ns: string[]): HealthCheck {
  if (!a.length) return { name: "DNS", level: "fail", detail: `No A record. Nameservers: ${ns.join(", ") || "none"}` };
  if (a.length > 0 && a.every((ip) => HOSTING_IPS.includes(ip))) return { name: "DNS", level: "ok", detail: `A → ${a.join(", ")} · NS ${ns.join(", ")}` };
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
