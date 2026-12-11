import { z } from "zod";

export const HOSTING_DNS_KEY = "HOSTING_DNS_RECORDS";
const recordsSchema = z.array(z.object({ type: z.enum(["A", "CNAME", "TXT"]), name: z.string().min(1).max(253), value: z.string().min(1).max(500) })).max(20);
export type HostingDnsRecord = z.infer<typeof recordsSchema>[number];
type Db = { from: (name: string) => any };
/** Cloudflare edge addresses that fallback.pelluxai.com resolves to; custom domains must reach Cloudflare first so it can issue their SSL certificate. */
export const PELLUX_IPS: string[] = ["104.21.88.86", "172.67.174.83"];
export const PELLUX_PRIMARY_IP = "104.21.88.86";
export const PELLUX_FALLBACK_HOST = "fallback.pelluxai.com";
/** Pellux records for every project: CNAME (ALIAS at the root) to the fallback host for apex + www — required when the registrar's DNS runs on Cloudflare (Porkbun), where direct A records hit Error 1000 — and a _pelluxai TXT per host proving this project owns it. */
export function pelluxDnsRecords(domain: string, projectId: string): HostingDnsRecord[] {
  const d = domain.toLowerCase().replace(/\.$/, "");
  const apex = d.replace(/^www\./, "");
  const hosts = d.split(".").length > 2 && !d.startsWith("www.") ? [d] : [apex, `www.${apex}`];
  const value = `pellux_verify=${projectId}`;
  return [
    ...hosts.map(name => ({ type: "CNAME" as const, name, value: PELLUX_FALLBACK_HOST })),
    ...hosts.map(name => ({ type: "TXT" as const, name: `_pelluxai.${name}`, value })),
  ];
}
export function canAutomaticallyActivateDomain(domain: string, records: HostingDnsRecord[]) {
  return records.some(record => (record.type === "A" || record.type === "CNAME") && record.name === domain)
    && records.some(record => record.type === "TXT" && record.name === `_pelluxai.${domain}` && record.value.startsWith("pellux_verify="));
}
export async function hostingDnsRecords(db: Db, projectId: string): Promise<HostingDnsRecord[]> {
  const { data, error } = await db.from("project_secrets").select("value").eq("project_id", projectId).eq("name", HOSTING_DNS_KEY).maybeSingle();
  if (error) throw new Error("Could not load hosting instructions");
  try { return recordsSchema.parse(JSON.parse(data?.value ?? "[]")); }
  catch { throw new Error("Hosting instructions need to be refreshed"); }
}

export async function inspectDomainDns(domain: string, records: HostingDnsRecord[], fetcher: typeof fetch = fetch) {
  const resolvers = ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"];
  const proofs = records.filter(record => record.type === "TXT" && (record.name === `_pelluxai.${domain}`));
  const configuredAddresses = records.filter(record => record.type === "A" && record.name === domain).map(record => record.value);
  const lookup = async (resolver: string, name: string, type: "A" | "TXT") => {
    const response = await fetcher(`${resolver}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error("DNS lookup failed");
    const payload = await response.json() as { Status?: number; Answer?: { type: number; data: string }[] };
    if (payload.Status !== 0 && payload.Status !== 3) throw new Error("DNS resolver unavailable");
    return (payload.Answer ?? []).filter(answer => answer.type === (type === "A" ? 1 : 16)).map(answer => answer.data.replace(/^"|"$/g, "").replace(/"\s+"/g, ""));
  };
  const results = await Promise.allSettled(resolvers.map(async resolver => {
    const [addresses, targets, proofValues] = await Promise.all([
      lookup(resolver, domain, "A"),
      configuredAddresses.length ? Promise.resolve(configuredAddresses) : lookup(resolver, "pelluxai.com", "A"),
      Promise.all(proofs.map(record => lookup(resolver, record.name, "TXT"))),
    ]);
    return {
      addresses, targets,
      routing: addresses.length > 0 && targets.length > 0 && addresses.every(address => targets.includes(address) || PELLUX_IPS.includes(address)),
      proof: proofs.length > 0 && proofs.every((record, i) => proofValues[i]?.includes(record.value)),
    };
  }));
  const answers = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  if (answers.length !== resolvers.length) return { verified: false, available: false, message: "DNS checks could not finish. Try again; your saved verification state has not changed.", addresses: answers.flatMap(answer => answer.addresses) };
  const verified = answers.every(answer => answer.routing && answer.proof);
  const missingRouting = answers.some(answer => !answer.routing);
  const missingProof = answers.some(answer => !answer.proof);
  return { verified, available: true, addresses: [...new Set(answers.flatMap(answer => answer.addresses))], message: verified
    ? "DNS routing and configured ownership records verified. Sign-in can use this address when HTTPS hosting is ready."
    : `${missingRouting ? "The A record is missing, conflicting or not pointing to Pellux. " : ""}${missingProof ? "The required ownership TXT record is missing or incorrect. " : ""}Correct the records at the provider serving your nameservers.` };
}

export async function verifyStoredProjectDns(db: Db, projectId: string, domain: string) {
  void db;
  return inspectDomainDns(domain, pelluxDnsRecords(domain, projectId));
}