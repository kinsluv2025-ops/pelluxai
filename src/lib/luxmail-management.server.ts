import { z } from "zod";

const domainSchema = z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
const aliasSchema = z.object({ address: z.string().trim().toLowerCase().max(254).regex(/^[a-z0-9._-]{1,64}@[a-z0-9.-]+$/), mailboxId: z.string().uuid() });
import { readDeliveries, refreshDelivery, signingReady } from "./luxmail-delivery.server";

const scope = (projectId: string) => ({ project_id: projectId, account_id: projectId });

export async function aliases(db: any, projectId: string) {
  const { data, error } = await db.from("project_fn_config").select("config_key,config_value").match(scope(projectId)).like("config_key", "mail_alias:%");
  if (error) throw error;
  return (data ?? []).flatMap((r: any) => { try { return [JSON.parse(r.config_value)]; } catch { return []; } });
}

export async function saveAlias(db: any, projectId: string, input: unknown) {
  const parsed = aliasSchema.safeParse(input);
  if (!parsed.success) return { error: "Enter a valid alias and choose a mailbox." };
  const { address, mailboxId } = parsed.data;
  // Only addresses on the configured inbound domain can receive through this webhook.
  if (!address.endsWith("@inbox.pelluxai.com")) return { error: "Receiving aliases currently use @inbox.pelluxai.com." };
  const { data: box } = await db.from("app_mailboxes").select("id,address,status").eq("project_id", projectId).eq("id", mailboxId).maybeSingle();
  if (!box || box.status !== "active") return { error: "Choose an active mailbox in this project." };
  const local = address.split("@")[0];
  const { data: collision } = await db.from("app_mailboxes").select("id").eq("project_id", projectId).in("address", [address, `${local}@pelluxai.com`]).maybeSingle();
  if (collision) return { error: "That address already belongs to a mailbox." };
  const record = { address, mailboxId, destination: box.address, createdAt: new Date().toISOString() };
  const { error } = await db.from("project_fn_config").upsert({ ...scope(projectId), config_key: `mail_alias:${address}`, config_value: JSON.stringify(record), updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
  if (error) throw error;
  return { alias: record };
}

export async function deleteAlias(db: any, projectId: string, address: unknown) {
  const parsed = aliasSchema.shape.address.safeParse(address);
  if (!parsed.success) return { error: "Invalid alias." };
  const { error } = await db.from("project_fn_config").delete().match({ ...scope(projectId), config_key: `mail_alias:${parsed.data}` });
  if (error) throw error;
  return { ok: true };
}

export async function mailLogs(db: any, projectId: string, key: string | null = null) {
  const { data: boxes, error } = await db.from("app_mailboxes").select("id,address").eq("project_id", projectId);
  if (error) throw error;
  const ids = (boxes ?? []).map((b: any) => b.id);
  const { data: messages, error: readError } = ids.length ? await db.from("app_mailbox_messages").select("id,external_id,mailbox_id,direction,from_addr,to_addr,subject,created_at").in("mailbox_id", ids).order("created_at", { ascending: false }).limit(200) : { data: [], error: null };
  if (readError) throw readError;
  const { data: legacy } = await db.from("project_fn_config").select("config_key,config_value").match(scope(projectId)).in("config_key", ["mail_outbox", "mail_inbox"]);
  await refreshDelivery(db,projectId,key);
  const deliveries = await readDeliveries(db,projectId);
  const statuses = new Map<string, any>(deliveries.map((d: any): [string, any]=>[d.id,d]));
  const logs = (messages ?? []).map((m: any) => ({ id: m.id, at: m.created_at, from: m.from_addr, to: m.to_addr, subject: m.subject, status: m.direction === "in" ? "received" : statuses.get(m.external_id)?.status || "accepted" }));
  for (const r of legacy ?? []) {
    let list: any[] = []; try { list = JSON.parse(r.config_value); } catch {}
    if (!Array.isArray(list)) continue;
    for (const m of list) logs.push({ id: m.id, at: m.receivedAt ?? m.sentAt, from: m.from, to: m.to, subject: m.subject, status: r.config_key === "mail_inbox" ? "received" : statuses.get(m.providerId)?.status || "accepted" });
  }
  for(const d of deliveries) logs.push({id:d.id,at:d.at,from:d.from,to:d.to,subject:d.subject,status:d.status});
  return [...new Map(logs.map((m: any) => [`${m.at}:${m.from}:${m.to}:${m.subject}`, m])).values()].sort((a: any, b: any) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 200);
}

async function resolveDns(name: string, type: string): Promise<string[]> {
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("DNS unavailable");
  const data: any = await r.json();
  if (![0, 3].includes(data.Status)) throw new Error("DNS unavailable");
  return (data.Answer ?? []).filter((a: any) => a.type === (type === "MX" ? 15 : type === "CNAME" ? 5 : 16)).map((a: any) => String(a.data));
}

export function dnsMatches(type: string, expected: string, values: string[], priority?: number) {
  const clean = (v: string) => v.replace(/"\s*"/g, "").replace(/^"|"$/g, "").replace(/\.$/, "").trim();
  return values.some((v) => type === "MX" ? clean(v).toLowerCase() === `${priority ?? 10} ${clean(expected).toLowerCase()}` : type === "CNAME" ? clean(v).toLowerCase() === clean(expected).toLowerCase() : clean(v) === clean(expected));
}

export function dnsSummary(records: { type: string; host: string; value: string; status: string; purpose?: string }[]) {
  const summarize = (rows: typeof records) => !rows.length ? "not-configured" : rows.some(r => r.status === "unavailable") ? "unavailable" : rows.every(r => r.status === "verified") ? "verified" : "missing";
  return {
    mx: summarize(records.filter(r => r.type === "MX")),
    spf: summarize(records.filter(r => r.purpose === "SPF" || (r.type === "TXT" && r.value.replace(/^"/, "").startsWith("v=spf1")))),
    dkim: summarize(records.filter(r => r.host.includes("._domainkey"))),
  };
}

export async function domainRecords(domainInput: unknown, key: string | null, verify = false) {
  const p = domainSchema.safeParse(domainInput);
  if (!p.success) return { error: "Enter a valid domain name." };
  const domain = p.data;
  const inspectPublicDns = async () => {
    const records = await Promise.all(["MX", "TXT"].map(async type => {
      try {
        const answers = await resolveDns(domain, type);
        const actual = type === "TXT" ? answers.filter(v => /^"?v=spf1\s/i.test(v)) : answers;
        return { type, host: "@", value: actual.join("\n"), priority: null, status: actual.length ? "verified" : "missing", actual };
      } catch { return { type, host: "@", value: "", priority: null, status: "unavailable", actual: [] }; }
    }));
    return { domain, providerStatus: "not-connected", checkedAt: new Date().toISOString(), records, summary: { mx: records[0]?.status ?? "unavailable", spf: records[1]?.status ?? "unavailable", dkim: "not-configured" }, message: "Public MX and SPF records checked. Connect this domain in Resend to verify the required records and its unique DKIM selector. Existing records alone do not enable LuxMail delivery." };
  };
  if (!key) return inspectPublicDns();
  const headers = { Authorization: `Bearer ${key}` };
  const response = await fetch("https://api.resend.com/domains", { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) return { error: "Cannot read sender domains. Use a Resend key with domain access." };
  const list: any = await response.json();
  let found = (list.data ?? []).find((d: any) => d.name === domain);
  if (!found) {
    // Register the domain so the provider issues its real MX/SPF/DKIM records instead of showing empty values.
    const add = await fetch("https://api.resend.com/domains", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ name: domain }), signal: AbortSignal.timeout(8000) });
    if (!add.ok) {
      const reason: any = await add.json().catch(() => ({}));
      const limit = /domain limit/i.test(String(reason?.message ?? ""));
      return { error: limit ? "The email service plan has reached its domain limit, so records for this domain can't be created yet. Upgrade the email plan or remove an unused domain, then try again." : "The email service could not add this domain yet. Try again shortly." };
    }
    found = await add.json();
    verify = false;
  }
  if(verify){const trigger=await fetch(`https://api.resend.com/domains/${encodeURIComponent(found.id)}/verify`,{method:"POST",headers,signal:AbortSignal.timeout(8000)});if(!trigger.ok)return {error:"The provider could not verify this domain yet."};}
  const r = await fetch(`https://api.resend.com/domains/${encodeURIComponent(found.id)}`, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return { error: "Could not read this domain’s DNS records." };
  const detail: any = await r.json();
  const records = await Promise.all((detail.records ?? []).filter((v: any) => ["MX", "TXT", "CNAME"].includes(v.type)).slice(0, 12).map(async (v: any) => {
    const host = String(v.name ?? "@");
    const fqdn = host === "@" ? domain : host === domain || host.endsWith(`.${domain}`) ? host : `${host}.${domain}`;
    try { const actual = await resolveDns(fqdn, v.type); return { purpose: String(v.record ?? ""), providerStatus: String(v.status ?? "unknown"), type: v.type, host, value: String(v.value), priority: v.priority ?? null, status: dnsMatches(v.type, String(v.value), actual, v.priority) ? "verified" : "missing", actual }; }
    catch { return { purpose: String(v.record ?? ""), providerStatus: String(v.status ?? "unknown"), type: v.type, host, value: String(v.value), priority: v.priority ?? null, status: "unavailable", actual: [] }; }
  }));
  const result = { domain, providerStatus: String(detail.status ?? "unknown"), sendingEnabled: detail.capabilities?.sending === "enabled" || (!detail.capabilities && detail.status === "verified"), checkedAt: new Date().toISOString(), records, summary: dnsSummary(records) };
  return {...result, signingReady:signingReady(result)};
}

export async function manageMail(db: any, projectId: string, action: string, input: any, key: string | null) {
  if (action === "mail-domain-delete") return removeDomainFromList(db, projectId, projectId, input.domain);
  if (action === "mail-alias-list") return { aliases: await aliases(db, projectId) };
  if (action === "mail-alias-save") return saveAlias(db, projectId, input);
  if (action === "mail-alias-delete") return deleteAlias(db, projectId, input.address);
  if (action === "mail-logs") return { logs: await mailLogs(db, projectId,key) };
  if (action === "mail-domain-check") return domainRecords(input.domain, key,true);
  if (action === "mail-domain-save") {
    const p = domainSchema.safeParse(input.domain);
    if (!p.success) return { error: "Enter a valid domain name." };
    if(!key)return {error:"Connect email sending in Admin before adding a sender domain."};
    const headers={Authorization:`Bearer ${key}`,"Content-Type":"application/json"};
    const list=await fetch("https://api.resend.com/domains",{headers});if(!list.ok)return {error:"Could not read sending domains."};
    const existing:any=await list.json();
    if(!(existing.data??[]).some((d:any)=>d.name===p.data)){const add=await fetch("https://api.resend.com/domains",{method:"POST",headers,body:JSON.stringify({name:p.data,capabilities:{sending:"enabled",receiving:"disabled"}})});if(!add.ok){const reason:any=await add.json().catch(()=>({}));return {error:/domain limit/i.test(String(reason?.message??""))?"The email service plan has reached its domain limit. Upgrade the email plan or remove an unused domain, then try again.":"The provider could not add this sender domain."};}}
    // One row per domain avoids lost updates between concurrent admin tabs.
    const { error } = await db.from("project_fn_config").upsert({ ...scope(projectId), config_key: `mail_domain:${p.data}`, config_value: p.data, updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
    if (error) throw error;
    await restoreDomainToList(db, projectId, projectId, p.data);
    return { ok: true, check: await domainRecords(p.data, key, false) };
  }
  const { data, error } = await db.from("project_fn_config").select("config_value").match(scope(projectId)).like("config_key", "mail_domain:%");
  if (error) throw error;
  const names = new Set<string>((data ?? []).map((d: any) => d.config_value));
  const { data: boxes } = await db.from("app_mailboxes").select("address").eq("project_id", projectId);
  for (const b of boxes ?? []) names.add(String(b.address).split("@")[1] ?? "");
  if (key) {
    const r = await fetch("https://api.resend.com/domains", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (r?.ok) { const d: any = await r.json(); for (const item of d.data ?? []) names.add(String(item.name)); }
  }
  const hidden = await removedDomains(db, projectId, projectId);
  return { domains: [...names].filter(name => name && !hidden.has(name)).sort() };
}

async function removedDomains(db: any, projectId: string, accountId: string) {
  const { data, error } = await db.from("project_fn_config").select("config_value").match({ project_id: projectId, account_id: accountId }).like("config_key", "mail_domain_removed:%");
  if (error) throw error;
  return new Set<string>((data ?? []).map((row: any) => String(row.config_value)));
}

async function restoreDomainToList(db: any, projectId: string, accountId: string, domain: string) {
  const { error } = await db.from("project_fn_config").delete().match({ project_id: projectId, account_id: accountId, config_key: `mail_domain_removed:${domain}` });
  if (error) throw error;
}

/** Only removes this scope's list entry; shared provider domains and mailbox data stay intact. */
export async function removeDomainFromList(db: any, projectId: string, accountId: string, domainInput: unknown) {
  const parsed = domainSchema.safeParse(domainInput);
  if (!parsed.success) return { error: "Enter a valid domain name." };
  const domain = parsed.data;
  if (accountId !== projectId) {
    const { data, error } = await db.from("project_fn_config").select("config_value").match({ project_id: projectId, account_id: accountId, config_key: `mail_domain:${domain}` });
    if (error) throw error;
    if (!data?.length) return { error: "This domain is not in your LuxMail list." };
  }
  const own = { project_id: projectId, account_id: accountId };
  const { error: hideError } = await db.from("project_fn_config").upsert({ ...own, config_key: `mail_domain_removed:${domain}`, config_value: domain, updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
  if (hideError) throw hideError;
  const { error } = await db.from("project_fn_config").delete().match({ ...own, config_key: `mail_domain:${domain}` });
  if (error) throw error;
  return { ok: true, domain };
}
/** Per-account domain management for non-admin users: they only see and check domains they added. */
export async function manageUserDomains(db: any, projectId: string, accountId: string, action: string, input: any, key: string | null) {
  if (action === "mail-domain-delete") return removeDomainFromList(db, projectId, accountId, input.domain);
  const own = { project_id: projectId, account_id: accountId };
  const list = async () => {
    const { data, error } = await db.from("project_fn_config").select("config_value").match(own).like("config_key", "mail_domain:%");
    if (error) throw error;
    const hidden = await removedDomains(db, projectId, accountId);
    return (data ?? []).map((d: any) => String(d.config_value)).filter((name: string) => name && !hidden.has(name)).sort() as string[];
  };
  if (action === "mail-domain-list") return { domains: await list() };
  const p = domainSchema.safeParse(input.domain);
  if (!p.success) return { error: "Enter a valid domain name." };
  if (action === "mail-domain-check") {
    if (!(await list()).includes(p.data)) return { error: "Add this domain first." };
    return domainRecords(p.data, key, true);
  }
  if (action === "mail-domain-save") {
    const { data: taken } = await db.from("project_fn_config").select("account_id").eq("project_id", projectId).eq("config_key", `mail_domain:${p.data}`).neq("account_id", accountId).limit(1);
    if (taken?.length) return { error: "This domain is already added by another account." };
    if ((await list()).length >= 3) return { error: "You can add up to 3 domains." };
    // Registering a domain uses the shared email-provider quota, so only paying LuxMail accounts may do it.
    // Everywhere else only the app owner (the Admin path) may add a domain to the app's email account.
    const { LUXMAIL_PROJECT, billingStatus } = await import("./luxmail-billing.server");
    if (projectId !== LUXMAIL_PROJECT) return { error: "Only the app owner can add sending domains." };
    {
      const sub: any = (await billingStatus(db, accountId)).subscription;
      const active = sub && ["active", "trialing"].includes(String(sub.status ?? "")) && (!sub.current_period_end || new Date(sub.current_period_end).getTime() > Date.now());
      if (!active) return { error: "An active LuxMail plan is required to add sending domains." };
    }
    if (key) {
      const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
      const r = await fetch("https://api.resend.com/domains", { headers, signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!r?.ok) return { error: "Could not read sending domains." };
      const existing: any = await r.json();
      if (!(existing.data ?? []).some((d: any) => d.name === p.data)) {
        const add = await fetch("https://api.resend.com/domains", { method: "POST", headers, body: JSON.stringify({ name: p.data, capabilities: { sending: "enabled", receiving: "disabled" } }) });
        if (!add.ok) { const reason: any = await add.json().catch(() => ({})); return { error: /domain limit/i.test(String(reason?.message ?? "")) ? "The email service plan has reached its domain limit. Upgrade the email plan or remove an unused domain, then try again." : "The provider could not add this sender domain." }; }
      }
    }
    const { error } = await db.from("project_fn_config").upsert({ ...own, config_key: `mail_domain:${p.data}`, config_value: p.data, updated_at: new Date().toISOString() }, { onConflict: "project_id,account_id,config_key" });
    if (error) throw error;
    await restoreDomainToList(db, projectId, accountId, p.data);
    return { ok: true, check: await domainRecords(p.data, key, false) };
  }
  return { error: "Unsupported action." };
}
