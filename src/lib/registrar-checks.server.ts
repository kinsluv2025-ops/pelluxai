import { namecheapFetch } from "./namecheap-fetch.server";
import { parseDynadotCheck, parseGodaddyCheck, parseNamecheapCheck, parsePorkbunCheck, transferEligibility, parseNamecheapTransfer, parseDynadotTransfer, type TransferStart, type RegistrarQuote, type TransferCheck } from "./registrar-checks";

type Creds = Record<string, string>;

/** Read-only availability and price quote. Never places an order. */
export async function checkAvailability(r: "namecheap" | "godaddy" | "dynadot" | "porkbun", v: Creds, domain: string): Promise<RegistrarQuote> {
  const signal = AbortSignal.timeout(15000);
  const sandbox = v["SANDBOX"] === "true";
  if (r === "namecheap") {
    const q = new URLSearchParams({ ApiUser: v["API_USER"] ?? "", ApiKey: v["API_KEY"] ?? "", UserName: v["API_USER"] ?? "", ClientIp: v["CLIENT_IP"] ?? "", Command: "namecheap.domains.check", DomainList: domain });
    return parseNamecheapCheck(await namecheapFetch(v, `https://${sandbox ? "api.sandbox.namecheap.com" : "api.namecheap.com"}/xml.response?${q}`), domain);
  }
  if (r === "godaddy") {
    const res = await fetch(`https://${sandbox ? "api.ote-godaddy.com" : "api.godaddy.com"}/v1/domains/available?domain=${encodeURIComponent(domain)}`, { headers: { Authorization: `sso-key ${v["API_KEY"]}:${v["API_SECRET"]}` }, signal });
    return parseGodaddyCheck(await res.json().catch(() => null), domain);
  }
  if (r === "dynadot") {
    const q = new URLSearchParams({ key: v["API_KEY"] ?? "", command: "search", domain0: domain, show_price: "1" });
    return parseDynadotCheck(await (await fetch(`https://api.dynadot.com/api3.json?${q}`, { signal })).json().catch(() => null), domain);
  }
  const res = await fetch(`https://api.porkbun.com/api/json/v3/domain/checkDomain/${encodeURIComponent(domain)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apikey: v["API_KEY"], secretapikey: v["SECRET_KEY"] }), signal });
  return parsePorkbunCheck(await res.json().catch(() => null), domain);
}

export async function checkTransfer(domain: string): Promise<TransferCheck> {
  const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(15000), redirect: "follow" });
  if (res.status === 404) return transferEligibility(null, domain);
  if (!res.ok) throw new Error("The public registry did not answer. Try again.");
  return transferEligibility(await res.json(), domain);
}

/** Places a REAL inbound transfer order (charged to the registrar account). The auth code is sent once and never stored or logged. */
export async function startTransfer(r: "namecheap" | "dynadot", v: Creds, domain: string, authCode: string): Promise<TransferStart> {
  const signal = AbortSignal.timeout(30000);
  if (r === "namecheap") {
    const sandbox = v["SANDBOX"] === "true";
    const body = new URLSearchParams({ ApiUser: v["API_USER"] ?? "", ApiKey: v["API_KEY"] ?? "", UserName: v["API_USER"] ?? "", ClientIp: v["CLIENT_IP"] ?? "", Command: "namecheap.domains.transfer.create", DomainName: domain, Years: "1", EPPCode: authCode });
    return parseNamecheapTransfer(await namecheapFetch(v, `https://${sandbox ? "api.sandbox.namecheap.com" : "api.namecheap.com"}/xml.response`, { method: "POST", body: body.toString() }, 30000), domain);
  }
  const body = new URLSearchParams({ key: v["API_KEY"] ?? "", command: "transfer", domain, auth: authCode });
  const res = await fetch(`https://api.dynadot.com/api3.json`, { method: "POST", body, signal });
  return parseDynadotTransfer(await res.json().catch(() => null), domain);
}

export type NamecheapContact = { firstName: string; lastName: string; address1: string; city: string; state: string; postalCode: string; country: string; phone: string; email: string };
export type RegistrarOrder = { ok: boolean; message: string; orderId?: string | undefined; charged?: string | undefined };

function ncBase(v: Creds) {
  return { host: `https://${v["SANDBOX"] === "true" ? "api.sandbox.namecheap.com" : "api.namecheap.com"}/xml.response`, auth: { ApiUser: v["API_USER"] ?? "", ApiKey: v["API_KEY"] ?? "", UserName: v["API_USER"] ?? "", ClientIp: v["CLIENT_IP"] ?? "" } };
}

/** Reads a Namecheap order reply without guessing: OK only when the API says the action succeeded. */
export function parseNamecheapOrder(xml: string, domain: string, verb: "registered" | "renewed"): RegistrarOrder {
  const err = xml.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1];
  if (!/Status="OK"/i.test(xml) || err) return { ok: false, message: err ? `Namecheap: ${err}` : "Namecheap did not confirm the order." };
  const done = verb === "registered" ? /Registered="true"/i.test(xml) : /Renew="true"/i.test(xml);
  if (!done) return { ok: false, message: `Namecheap did not confirm that ${domain} was ${verb}. Check your Namecheap account before retrying.` };
  const orderId = xml.match(/OrderID="(\d+)"/i)?.[1];
  const charged = xml.match(/ChargedAmount="([\d.]+)"/i)?.[1];
  return { ok: true, message: `${domain} was ${verb} with Namecheap.`, orderId, charged };
}

/** Places a REAL paid registration with Namecheap. Contact details are sent once and not stored. */
export async function registerNamecheap(v: Creds, domain: string, years: number, c: NamecheapContact): Promise<RegistrarOrder> {
  const { host, auth } = ncBase(v);
  const body = new URLSearchParams({ ...auth, Command: "namecheap.domains.create", DomainName: domain, Years: String(years), AddFreeWhoisguard: "yes", WGEnabled: "yes" });
  for (const role of ["Registrant", "Tech", "Admin", "AuxBilling"]) {
    body.set(`${role}FirstName`, c.firstName); body.set(`${role}LastName`, c.lastName); body.set(`${role}Address1`, c.address1);
    body.set(`${role}City`, c.city); body.set(`${role}StateProvince`, c.state); body.set(`${role}PostalCode`, c.postalCode);
    body.set(`${role}Country`, c.country); body.set(`${role}Phone`, c.phone); body.set(`${role}EmailAddress`, c.email);
  }
  return parseNamecheapOrder(await namecheapFetch(v, host, { method: "POST", body: body.toString() }, 30000), domain, "registered");
}

/** Places a REAL paid renewal of a domain already in the Namecheap account. */
export async function renewNamecheap(v: Creds, domain: string, years: number): Promise<RegistrarOrder> {
  const { host, auth } = ncBase(v);
  const body = new URLSearchParams({ ...auth, Command: "namecheap.domains.renew", DomainName: domain, Years: String(years) });
  return parseNamecheapOrder(await namecheapFetch(v, host, { method: "POST", body: body.toString() }, 30000), domain, "renewed");
}

/** Places a REAL paid registration with Porkbun. Porkbun requires the exact current price in pennies and uses the account's default contact details. */
export async function registerPorkbun(v: Creds, domain: string, costUsd: number): Promise<RegistrarOrder> {
  const res = await fetch(`https://api.porkbun.com/api/json/v3/domain/create/${encodeURIComponent(domain)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apikey: v["API_KEY"], secretapikey: v["SECRET_KEY"], cost: Math.round(costUsd * 100), agreeToTerms: "yes" }), signal: AbortSignal.timeout(30000) });
  const j: any = await res.json().catch(() => null);
  if (!j) return { ok: false, message: "Porkbun did not confirm the order." };
  if (j.status !== "SUCCESS") return { ok: false, message: `Porkbun: ${String(j.message ?? "the order was refused").slice(0, 200)}` };
  const orderId = j.orderId ?? j.response?.orderId;
  return { ok: true, message: `${domain} was registered with Porkbun.`, orderId: orderId ? String(orderId) : undefined };
}
