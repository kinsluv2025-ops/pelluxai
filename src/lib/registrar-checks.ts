// Pure helpers for registrar read-only checks; network calls live in registrar-checks.server.ts.
export type RegistrarQuote = { domain: string; available: boolean; price: number | null; currency: string | null; premium: boolean };
export type TransferCheck = { domain: string; eligible: boolean; reasons: string[] };

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function cleanDomain(value: unknown): string | null {
  const d = String(value ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0] ?? "";
  return d.length <= 253 && DOMAIN.test(d) ? d : null;
}

export function parseNamecheapCheck(xml: string, domain: string): RegistrarQuote {
  const tag = xml.match(/<DomainCheckResult\b[^>]*>/i)?.[0];
  if (!/Status="OK"/i.test(xml) || !tag) throw new Error(xml.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1] ?? "Namecheap could not check this domain");
  const attr = (n: string) => tag.match(new RegExp(`${n}="([^"]*)"`, "i"))?.[1];
  const premium = attr("IsPremiumName") === "true";
  const price = premium ? Number(attr("PremiumRegistrationPrice")) : NaN;
  return { domain, available: attr("Available") === "true", price: Number.isFinite(price) && price > 0 ? price : null, currency: Number.isFinite(price) && price > 0 ? "USD" : null, premium };
}

export function parseGodaddyCheck(j: any, domain: string): RegistrarQuote {
  if (typeof j?.available !== "boolean") throw new Error(j?.message ?? "GoDaddy could not check this domain");
  return { domain, available: j.available, price: typeof j.price === "number" ? j.price / 1_000_000 : null, currency: j.currency ?? null, premium: false };
}

export function parseDynadotCheck(j: any, domain: string): RegistrarQuote {
  const row = j?.SearchResponse?.SearchResults?.[0];
  if (!row || String(j?.SearchResponse?.ResponseCode) !== "0") throw new Error(j?.SearchResponse?.Error ?? "Dynadot could not check this domain");
  const price = Number(String(row.Price ?? "").match(/[\d.]+/)?.[0]);
  return { domain, available: String(row.Available).toLowerCase() === "yes", price: Number.isFinite(price) ? price : null, currency: Number.isFinite(price) ? "USD" : null, premium: false };
}

export function parsePorkbunCheck(j: any, domain: string): RegistrarQuote {
  if (j?.status !== "SUCCESS" || !j.response) throw new Error(j?.message ?? "Porkbun could not check this domain");
  const price = Number(j.response.price);
  return { domain, available: j.response.avail === "yes", price: Number.isFinite(price) ? price : null, currency: Number.isFinite(price) ? "USD" : null, premium: j.response.premium === "yes" };
}

/** Transfer eligibility from public registry (RDAP) data: registered, not transfer-locked, older than 60 days. */
export function transferEligibility(rdap: any, domain: string, now = Date.now()): TransferCheck {
  const reasons: string[] = [];
  if (!rdap) return { domain, eligible: false, reasons: ["Not registered — it can be booked instead of transferred."] };
  const status: string[] = (rdap.status ?? []).map((s: string) => s.toLowerCase());
  if (status.some((s) => s.includes("transfer prohibited") || s.includes("transferprohibited"))) reasons.push("Transfer lock is on — the owner must unlock it at their current registrar.");
  const reg = (rdap.events ?? []).find((e: any) => e.eventAction === "registration")?.eventDate;
  if (reg && now - Date.parse(reg) < 60 * 86_400_000) reasons.push("Registered less than 60 days ago — registries block transfers until then.");
  if (status.some((s) => s.includes("pending"))) reasons.push("The domain has a pending registry operation.");
  return { domain, eligible: reasons.length === 0, reasons };
}

export type TransferStart = { ok: boolean; domain: string; message: string; orderId?: string };
/** Registrars whose public API can start an inbound transfer with only the EPP code (account default contacts). */
export const TRANSFER_CAPABLE = ["namecheap", "dynadot"] as const;
export function cleanAuthCode(code: unknown): string | null {
  const c = typeof code === "string" ? code.trim() : "";
  return c.length >= 4 && c.length <= 64 && !/[\s<>"'&]/.test(c) ? c : null;
}
export function parseNamecheapTransfer(xml: string, domain: string): TransferStart {
  const err = xml.match(/<Error[^>]*>([^<]+)<\/Error>/i);
  if (err) return { ok: false, domain, message: err[1]!.trim().slice(0, 200) };
  const m = xml.match(/<DomainTransferCreateResult[^>]*Transfer="(true|false)"[^>]*>/i);
  const id = xml.match(/TransferID="(\d+)"/i)?.[1];
  if (m?.[1]?.toLowerCase() === "true") return { ok: true, domain, message: "Transfer started at Namecheap.", ...(id ? { orderId: id } : {}) };
  return { ok: false, domain, message: "Namecheap did not accept the transfer." };
}
export function parseDynadotTransfer(json: any, domain: string): TransferStart {
  const r = json?.TransferResponse ?? json?.transferResponse;
  const status = String(r?.Status ?? r?.status ?? "").toLowerCase();
  if (status === "success" || r?.ResponseCode === 0 || r?.ResponseCode === "0") return { ok: true, domain, message: "Transfer started at Dynadot.", ...(r?.OrderId ? { orderId: String(r.OrderId) } : {}) };
  return { ok: false, domain, message: String(r?.Error ?? r?.error ?? "Dynadot did not accept the transfer.").slice(0, 200) };
}
