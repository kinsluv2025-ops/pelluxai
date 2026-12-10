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

/** Sender address for a project: its own noreply@ only once verified, otherwise null (caller uses the shared sender). */
export function projectFromAddress(p: { email_domain?: string | null; email_domain_verified?: boolean | null }) {
  return p.email_domain && p.email_domain_verified ? `noreply@${p.email_domain}` : null;
}
