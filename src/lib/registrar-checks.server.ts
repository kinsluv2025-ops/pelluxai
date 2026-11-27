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
