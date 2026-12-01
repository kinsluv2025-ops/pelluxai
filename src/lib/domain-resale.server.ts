// Sells new domain registrations: buyer pays the owner's Stripe, then the owner's chosen registrar (Porkbun and/or Namecheap) registers the name in the buyer's contact details.
import { registrarOrder, type ResaleRegistrar } from "./domain-resale";
import { DEFAULT_RESALE, RESALE_ORDER_PREFIX, RESALE_SETTINGS_KEY, parseNamecheapPricing, readResaleSettings, resalePriceCents, type ResaleSettings } from "./domain-resale";
import type { NamecheapContact } from "./registrar-checks.server";

type Db = any;
type Order = { id: string; projectId: string; accountId: string; domain: string; years: 1; priceCents: number; costUsd: number; registrar?: ResaleRegistrar; status: "pending" | "registering" | "registered" | "refunded" | "needs_attention" | "expired"; sessionId?: string; contact?: NamecheapContact | null; registrarOrderId?: string; message?: string; createdAt: string; updatedAt: string };

const NC_FIELDS = ["API_USER", "API_KEY", "CLIENT_IP", "SANDBOX", "PROXY"];

async function namecheapCreds(db: Db, projectId: string) {
  const { data } = await db.from("project_secrets").select("name,value").eq("project_id", projectId).in("name", NC_FIELDS.map((f) => `REGISTRAR_NAMECHEAP_${f}`));
  const v: Record<string, string> = {};
  for (const r of data ?? []) v[String(r.name).slice("REGISTRAR_NAMECHEAP_".length)] = r.value;
  return v["API_USER"] && v["API_KEY"] && v["CLIENT_IP"] ? v : null;
}

async function porkbunCreds(db: Db, projectId: string) {
  const { data } = await db.from("project_secrets").select("name,value").eq("project_id", projectId).in("name", ["REGISTRAR_PORKBUN_API_KEY", "REGISTRAR_PORKBUN_SECRET_KEY"]);
  const v: Record<string, string> = {};
  for (const r of data ?? []) v[String(r.name).slice("REGISTRAR_PORKBUN_".length)] = r.value;
  return v["API_KEY"] && v["SECRET_KEY"] ? v : null;
}
const credsFor = (db: Db, projectId: string, r: ResaleRegistrar) => (r === "porkbun" ? porkbunCreds(db, projectId) : namecheapCreds(db, projectId));

export async function getResaleSettings(db: Db, projectId: string): Promise<ResaleSettings> {
  const { data } = await db.from("project_secrets").select("value").eq("project_id", projectId).eq("name", RESALE_SETTINGS_KEY).maybeSingle();
  return data ? readResaleSettings(data.value) : DEFAULT_RESALE;
}

export async function saveResaleSettings(db: Db, projectId: string, s: ResaleSettings) {
  const { error } = await db.from("project_secrets").upsert({ project_id: projectId, name: RESALE_SETTINGS_KEY, value: JSON.stringify(s), updated_at: new Date().toISOString() }, { onConflict: "project_id,name" });
  if (error) throw new Error("Could not save domain selling settings");
}

export type ResaleQuote = { ok: true; domain: string; available: boolean; priceCents?: number; currency?: "usd"; reason?: string } | { ok: false; message: string };

/** Live availability and the customer price. Premium names are not sold here because their price can change. */
type Quote = ResaleQuote & { costUsd?: number; registrar?: ResaleRegistrar };

async function quoteWith(r: ResaleRegistrar, v: Record<string, string>, domain: string, s: ResaleSettings): Promise<Quote> {
  const { checkAvailability } = await import("./registrar-checks.server");
  const q = await checkAvailability(r, v, domain);
  if (!q.available) return { ok: true, domain, available: false, reason: "This name is already registered." };
  if (q.premium) return { ok: true, domain, available: false, reason: "This is a premium name. Buy it directly at a registrar." };
  const tld = domain.slice(domain.indexOf(".") + 1);
  let cost: number | null = null;
  if (r === "porkbun") cost = q.price && q.price > 0 ? Math.round(q.price * 100) / 100 : null;
  else {
    const { namecheapFetch } = await import("./namecheap-fetch.server");
    const host = v["SANDBOX"] === "true" ? "api.sandbox.namecheap.com" : "api.namecheap.com";
    const p = new URLSearchParams({ ApiUser: v["API_USER"] ?? "", ApiKey: v["API_KEY"] ?? "", UserName: v["API_USER"] ?? "", ClientIp: v["CLIENT_IP"] ?? "", Command: "namecheap.users.getPricing", ProductType: "DOMAIN", ActionName: "REGISTER", ProductName: tld });
    cost = parseNamecheapPricing(await namecheapFetch(v, `https://${host}/xml.response?${p}`, {}, 20000));
  }
  if (cost === null) return { ok: true, domain, available: false, reason: `Prices for .${tld} are not available here. Buy it at a registrar.` };
  const priceCents = resalePriceCents(cost, s);
  if (priceCents > s.maxPriceCents) return { ok: true, domain, available: false, reason: "This name costs more than this site sells. Buy it at a registrar." };
  return { ok: true, domain, available: true, priceCents, currency: "usd", costUsd: cost, registrar: r };
}

/** Live availability and the customer price from the owner's chosen registrar, falling back to the next one when it is not connected, errors or can't sell the name. */
export async function quoteDomain(db: Db, projectId: string, domain: string): Promise<Quote> {
  const s = await getResaleSettings(db, projectId);
  if (!s.enabled) return { ok: false, message: "Buying domains here is not switched on yet." };
  let last: Quote | null = null;
  for (const r of registrarOrder(s.provider)) {
    const v = await credsFor(db, projectId, r);
    if (!v) continue;
    try { const q = await quoteWith(r, v, domain, s); if (q.ok && q.available) return q; last = q; }
    catch { /* try the next registrar */ }
  }
  return last ?? { ok: false, message: "Domain buying is not connected yet. Please try again later." };
}

export type ResaleTestStep = { registrar: ResaleRegistrar; connected: boolean; result: "would_sell" | "not_available" | "error" | "not_connected" | "skipped"; costUsd?: number | undefined; priceCents?: number | undefined; message: string };

/** Owner-only dry run: walks the chosen registrar order with read-only availability and price checks. Never creates an order, a payment or a registration. */
export async function testResale(db: Db, projectId: string, domain: string, provider?: ResaleSettings["provider"]) {
  const s = await getResaleSettings(db, projectId);
  const chosen = provider ?? s.provider;
  const steps: ResaleTestStep[] = [];
  let winner: ResaleRegistrar | null = null;
  for (const r of registrarOrder(chosen)) {
    const name = r === "porkbun" ? "Porkbun" : "Namecheap";
    if (winner) { steps.push({ registrar: r, connected: true, result: "skipped", message: `Not needed — ${winner === "porkbun" ? "Porkbun" : "Namecheap"} would handle this sale.` }); continue; }
    const v = await credsFor(db, projectId, r);
    if (!v) { steps.push({ registrar: r, connected: false, result: "not_connected", message: `${name} keys are not saved, so it would be skipped.` }); continue; }
    try {
      const q = await quoteWith(r, v, domain, s);
      if (q.ok && q.available) { winner = r; steps.push({ registrar: r, connected: true, result: "would_sell", costUsd: q.costUsd, priceCents: q.priceCents, message: `${name} would register it: cost $${q.costUsd?.toFixed(2)}, customer pays $${((q.priceCents ?? 0) / 100).toFixed(2)}.` }); }
      else steps.push({ registrar: r, connected: true, result: "not_available", message: `${name}: ${q.ok ? q.reason ?? "can't sell this name." : q.message}` });
    } catch { steps.push({ registrar: r, connected: true, result: "error", message: `${name} did not answer or rejected the keys, so the next choice would be tried.` }); }
  }
  const { stripeSecretKey, stripeWebhookSecret } = await import("./stripe.server");
  const payments = !!(await stripeSecretKey()) && !!(await stripeWebhookSecret());
  return { test: true, purchased: false, domain, provider: chosen, sellingOn: s.enabled, paymentsReady: payments, winner, steps };
}

const key = (id: string) => RESALE_ORDER_PREFIX + id;
async function readOrder(db: Db, projectId: string, id: string): Promise<{ raw: string; order: Order } | null> {
  const { data } = await db.from("project_secrets").select("value").eq("project_id", projectId).eq("name", key(id)).maybeSingle();
  if (!data) return null;
  try { return { raw: data.value, order: JSON.parse(data.value) }; } catch { return null; }
}
/** Compare-and-swap write so two webhook deliveries can never both register the same order. */
async function swapOrder(db: Db, projectId: string, raw: string, next: Order) {
  const { data, error } = await db.from("project_secrets").update({ value: JSON.stringify(next), updated_at: next.updatedAt }).eq("project_id", projectId).eq("name", key(next.id)).eq("value", raw).select("name");
  return !error && (data?.length ?? 0) > 0;
}

export async function startCheckout(db: Db, projectId: string, account: { id: string; email?: string | null }, domain: string, contact: NamecheapContact, appUrl: string) {
  const q = await quoteDomain(db, projectId, domain);
  if (!q.ok) throw new Error(q.message);
  if (!q.available || !q.priceCents || q.costUsd === undefined || !q.registrar) throw new Error(q.reason ?? "This name can't be bought here.");
  const { stripeRequest, stripeSecretKey, stripeWebhookSecret } = await import("./stripe.server");
  if (!(await stripeSecretKey()) || !(await stripeWebhookSecret())) throw new Error("Payments are not set up yet. Please try again later.");
  const now = new Date().toISOString();
  const order: Order = { id: crypto.randomUUID(), projectId, accountId: account.id, domain, years: 1, priceCents: q.priceCents, costUsd: q.costUsd, registrar: q.registrar, status: "pending", contact, createdAt: now, updatedAt: now };
  const meta = { purpose: "domain_resale", resale_order_id: order.id, project_id: projectId };
  const form: Record<string, string> = {
    mode: "payment", "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(q.priceCents),
    "line_items[0][price_data][product_data][name]": `${domain} — 1 year domain registration`,
    success_url: `${appUrl}?domain_checkout=success`, cancel_url: `${appUrl}?domain_checkout=cancelled`, expires_at: String(Math.floor(Date.now() / 1000) + 1800),
  };
  for (const [k, v] of Object.entries(meta)) { form[`metadata[${k}]`] = v; form[`payment_intent_data[metadata][${k}]`] = v; }
  if (account.email) form["customer_email"] = account.email;
  const { error } = await db.from("project_secrets").insert({ project_id: projectId, name: key(order.id), value: JSON.stringify(order), updated_at: now });
  if (error) throw new Error("Could not start the order");
  const session = await stripeRequest<{ id: string; url: string }>("/checkout/sessions", form, { idempotencyKey: `domain-resale-${order.id}` });
  const r = await readOrder(db, projectId, order.id);
  if (!r || !(await swapOrder(db, projectId, r.raw, { ...r.order, sessionId: session.id }))) throw new Error("Could not save the order");
  return { url: session.url, priceCents: q.priceCents };
}

export async function listOrders(db: Db, projectId: string, accountId?: string) {
  const { data } = await db.from("project_secrets").select("value").eq("project_id", projectId).like("name", `${RESALE_ORDER_PREFIX}%`).order("updated_at", { ascending: false }).limit(200);
  const out: Record<string, unknown>[] = [];
  for (const r of data ?? []) {
    try {
      const o: Order = JSON.parse(r.value);
      if (accountId && o.accountId !== accountId) continue;
      if (o.status === "pending" && !o.sessionId) continue;
      const { contact: _c, projectId: _p, costUsd, ...rest } = o;
      out.push(accountId ? rest : { ...rest, costUsd });
    } catch { /* skip unreadable rows */ }
  }
  return out;
}

/** Called only from the signed Stripe webhook. Re-reads the session from Stripe, then registers once; refunds when the registrar clearly refuses. */
export async function fulfillResale(db: Db, sessionId: unknown): Promise<boolean> {
  if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return false;
  const { stripeRequest } = await import("./stripe.server");
  const s = await stripeRequest<any>(`/checkout/sessions/${encodeURIComponent(sessionId)}`, {}, { method: "GET" });
  if (s.metadata?.purpose !== "domain_resale") return false;
  const projectId = String(s.metadata.project_id ?? ""), id = String(s.metadata.resale_order_id ?? "");
  const r = await readOrder(db, projectId, id);
  if (!r) return true;
  const o = r.order;
  if (o.status !== "pending" || o.sessionId !== s.id) return true;
  if (s.mode !== "payment" || s.payment_status !== "paid" || s.amount_total !== o.priceCents || s.currency !== "usd") return true;
  const claimed: Order = { ...o, status: "registering", updatedAt: new Date().toISOString() };
  if (!(await swapOrder(db, projectId, r.raw, claimed))) return true;
  const raw2 = JSON.stringify(claimed);
  const finish = (patch: Partial<Order>) => swapOrder(db, projectId, raw2, { ...claimed, ...patch, contact: null, updatedAt: new Date().toISOString() });
  const refund = async (message: string) => {
    const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
    try { await stripeRequest("/refunds", { payment_intent: pi }, { idempotencyKey: `domain-resale-refund-${o.id}` }); await finish({ status: "refunded", message }); }
    catch { await finish({ status: "needs_attention", message: `${message} The automatic refund failed; refund it in Stripe.` }); }
  };
  if (!o.contact) { await refund("The order details were missing, so the payment was refunded."); return true; }
  const { checkAvailability, registerNamecheap, registerPorkbun } = await import("./registrar-checks.server");
  const settings = await getResaleSettings(db, projectId);
  const first: ResaleRegistrar = o.registrar ?? "namecheap";
  // Try the registrar that quoted the price, then the backup only if the owner chose one; a backup is used only when the first clearly refused.
  const tries = [first, ...registrarOrder(settings.provider).filter((r) => r !== first)];
  let lastRefusal = "Domain buying was not connected, so the payment was refunded.";
  for (const r of tries) {
    const name = r === "porkbun" ? "Porkbun" : "Namecheap";
    const v = await credsFor(db, projectId, r);
    if (!v) continue;
    let cost: number | null = null;
    try {
      const q = await checkAvailability(r, v, o.domain);
      if (!q.available || q.premium) { await refund("Someone registered this name first, so the payment was refunded."); return true; }
      cost = q.price;
    } catch { await finish({ status: "needs_attention", registrar: r, message: `${name} did not answer the final availability check. Check ${name}, then register or refund by hand.` }); return true; }
    if (r === "porkbun" && (!cost || resalePriceCents(cost, settings) > o.priceCents)) { lastRefusal = "Porkbun's price changed, so the payment was refunded."; continue; }
    try {
      const res = r === "porkbun" ? await registerPorkbun(v, o.domain, cost ?? 0) : await registerNamecheap(v, o.domain, 1, o.contact);
      if (res.ok) { await finish({ status: "registered", registrar: r, message: res.message, ...(res.orderId ? { registrarOrderId: res.orderId } : {}) }); return true; }
      if (/did not confirm/i.test(res.message)) { await finish({ status: "needs_attention", registrar: r, message: `${res.message} Check ${name} before refunding.` }); return true; }
      lastRefusal = `${res.message} The payment was refunded.`;
    } catch { await finish({ status: "needs_attention", registrar: r, message: `${name} did not answer. Check ${name} before retrying or refunding, so the name is not ordered twice.` }); return true; }
  }
  await refund(lastRefusal);
  return true;
}
