// Per-project sending domains, verified through Resend. Server-only.
const API = "https://api.resend.com/domains";
export const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export type EmailDnsRecord = { type: string; name: string; value: string; priority?: number; status: string };
export type EmailDomainState = { domain: string | null; verified: boolean; status: string; records: EmailDnsRecord[]; error?: string };

function key() { return process.env["RESEND_API_KEY"]?.trim() || null; }

async function find(k: string, domain: string) {
  const r = await fetch(API, { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const list: any = await r.json();
  return (list.data ?? []).find((d: any) => d.name === domain) ?? null;
}

/** Registers the domain with the provider if needed, optionally asks it to re-verify, and returns its live records. */
export async function domainState(domain: string, opts: { create?: boolean; verify?: boolean } = {}): Promise<EmailDomainState> {
  const k = key();
  if (!k) return { domain, verified: false, status: "unavailable", records: [], error: "Email sending isn't configured yet." };
  let found = await find(k, domain);
  if (!found && opts.create) {
    const add = await fetch(API, { method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" }, body: JSON.stringify({ name: domain }), signal: AbortSignal.timeout(8000) });
    if (!add.ok) return { domain, verified: false, status: "error", records: [], error: "This domain could not be added for sending." };
    found = await add.json();
  }
  if (!found) return { domain, verified: false, status: "not_added", records: [] };
  if (opts.verify) await fetch(`${API}/${encodeURIComponent(found.id)}/verify`, { method: "POST", headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  const r = await fetch(`${API}/${encodeURIComponent(found.id)}`, { headers: { Authorization: `Bearer ${k}` }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return { domain, verified: false, status: "error", records: [], error: "Could not read this domain's status." };
  const d: any = await r.json();
  const records: EmailDnsRecord[] = (d.records ?? []).map((x: any) => ({ type: x.type, name: x.name, value: x.value, ...(x.priority != null ? { priority: x.priority } : {}), status: x.status ?? "pending" }));
  return { domain, verified: d.status === "verified", status: d.status ?? "pending", records };
}

/** TXT record proving this project controls the sending domain, checked before any provider verification. */
export function ownershipRecord(domain: string, projectId: string, status = "pending"): EmailDnsRecord {
  return { type: "TXT", name: `_pelluxai.${domain}`, value: `pellux_verify=${projectId}`, status };
}

/** True only when public DNS shows this project's ownership TXT on the domain. */
export async function ownsEmailDomain(domain: string, projectId: string): Promise<boolean> {
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(`_pelluxai.${domain}`)}&type=TXT`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return false;
    const j: any = await r.json();
    const want = `pellux_verify=${projectId}`;
    return (j.Answer ?? []).some((a: any) => a.type === 16 && String(a.data).replace(/"\s*"/g, "").replace(/"/g, "").trim() === want);
  } catch { return false; }
}

/** Live state plus the ownership record; asks the provider to verify only after ownership is proven. */
export async function ownedDomainState(domain: string, projectId: string, opts: { create?: boolean; verify?: boolean } = {}): Promise<EmailDomainState> {
  const owned = opts.verify ? await ownsEmailDomain(domain, projectId) : false;
  const s = await domainState(domain, { create: opts.create === true, verify: opts.verify === true && owned });
  const records = [ownershipRecord(domain, projectId, owned ? "verified" : "pending"), ...s.records];
  if (opts.verify && !owned) return { ...s, verified: false, records, error: s.error ?? "Add the _pelluxai TXT record first so we can confirm you own this domain." };
  return { ...s, records };
}

/** Sender address for a project: its own noreply@ only once verified, otherwise null (caller uses the shared sender). */
export function projectFromAddress(p: { email_domain?: string | null; email_domain_verified?: boolean | null }) {
  return p.email_domain && p.email_domain_verified ? `noreply@${p.email_domain}` : null;
}
