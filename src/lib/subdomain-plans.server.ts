// Yearly subdomain plans: buyers pay the owner's Stripe; plans activate only from signed, re-fetched Stripe state.
import { DEFAULT_SUBDOMAIN_SETTINGS, SUBDOMAIN_CHECKOUT_PREFIX, SUBDOMAIN_NAME_PREFIX, SUBDOMAIN_PLAN_PREFIX, SUBDOMAIN_SETTINGS_KEY, checkSubdomainLabel, planIsActive, readSubdomainSettings, remainingSlots, type SubdomainSettings } from "./subdomain-plans";

type Db = any;
type PlanRecord = { accountId: string; email?: string | null; planId: string; limit: number | null; priceCents: number; status: string; subscriptionId?: string; customerId?: string; periodEnd?: string | null; cancelAtPeriodEnd?: boolean; updatedAt: string };
type Pending = { id: string; accountId: string; email?: string | null; planId: string; limit: number | null; priceCents: number; createdAt: string };

async function getRow(db: Db, projectId: string, name: string) {
  const { data } = await db.from("project_secrets").select("value").eq("project_id", projectId).eq("name", name).maybeSingle();
  if (!data) return null;
  try { return JSON.parse(data.value); } catch { return null; }
}
async function putRow(db: Db, projectId: string, name: string, value: unknown) {
  const { error } = await db.from("project_secrets").upsert({ project_id: projectId, name, value: JSON.stringify(value), updated_at: new Date().toISOString() }, { onConflict: "project_id,name" });
  if (error) throw new Error("Could not save");
}
async function listRows(db: Db, projectId: string, prefix: string): Promise<any[]> {
  const { data } = await db.from("project_secrets").select("value").eq("project_id", projectId).like("name", `${prefix}%`).limit(5000);
  const out: any[] = [];
  for (const r of data ?? []) { try { out.push(JSON.parse(r.value)); } catch { /* skip */ } }
  return out;
}

export async function getSubdomainSettings(db: Db, projectId: string): Promise<SubdomainSettings> {
  const v = await getRow(db, projectId, SUBDOMAIN_SETTINGS_KEY);
  return v ? readSubdomainSettings(v) : DEFAULT_SUBDOMAIN_SETTINGS;
}
export async function saveSubdomainSettings(db: Db, projectId: string, s: SubdomainSettings) {
  await putRow(db, projectId, SUBDOMAIN_SETTINGS_KEY, s);
}

async function namesFor(db: Db, projectId: string, accountId?: string) {
  const all = await listRows(db, projectId, SUBDOMAIN_NAME_PREFIX);
  return accountId ? all.filter((n) => n.accountId === accountId) : all;
}

/** What a signed-in buyer sees: plans, their plan and their subdomains. */
export async function buyerState(db: Db, projectId: string, accountId: string) {
  const s = await getSubdomainSettings(db, projectId);
  const plan: PlanRecord | null = await getRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + accountId);
  const names = await namesFor(db, projectId, accountId);
  const active = planIsActive(plan);
  return {
    enabled: s.enabled, baseDomain: s.baseDomain, plans: s.plans,
    plan: plan ? { planId: plan.planId, limit: plan.limit, priceCents: plan.priceCents, status: active ? "active" : plan.status === "active" ? "expired" : plan.status, periodEnd: plan.periodEnd ?? null, cancelAtPeriodEnd: !!plan.cancelAtPeriodEnd } : null,
    remaining: active && plan ? remainingSlots(plan.limit, names.length) : 0,
    subdomains: names.map((n) => ({ label: n.label, host: `${n.label}.${s.baseDomain}`, createdAt: n.createdAt })),
  };
}

export async function startPlanCheckout(db: Db, projectId: string, account: { id: string; email?: string | null }, planId: string, appUrl: string) {
  const s = await getSubdomainSettings(db, projectId);
  if (!s.enabled) throw new Error("Subdomain plans are not switched on yet.");
  const p = s.plans.find((x) => x.id === planId);
  if (!p) throw new Error("Pick a plan.");
  const current: PlanRecord | null = await getRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + account.id);
  if (planIsActive(current) && !current?.cancelAtPeriodEnd) throw new Error("You already have an active plan. Cancel it first to switch plans.");
  const { stripeRequest, stripeSecretKey, stripeWebhookSecret } = await import("./stripe.server");
  if (!(await stripeSecretKey()) || !(await stripeWebhookSecret())) throw new Error("Payments are not set up yet. Please try again later.");
  const pending: Pending = { id: crypto.randomUUID(), accountId: account.id, email: account.email ?? null, planId: p.id, limit: p.limit, priceCents: p.priceCents, createdAt: new Date().toISOString() };
  await putRow(db, projectId, SUBDOMAIN_CHECKOUT_PREFIX + pending.id, pending);
  const meta = { purpose: "subdomain_plan", project_id: projectId, checkout_id: pending.id, account_id: account.id };
  const form: Record<string, string> = {
    mode: "subscription", "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(p.priceCents),
    "line_items[0][price_data][recurring][interval]": "year",
    "line_items[0][price_data][product_data][name]": `${p.name} subdomain plan — ${p.limit ?? "unlimited"} subdomains on ${s.baseDomain}`,
    success_url: `${appUrl}?subdomain_checkout=success`, cancel_url: `${appUrl}?subdomain_checkout=cancelled`,
  };
  for (const [k, v] of Object.entries(meta)) { form[`metadata[${k}]`] = v; form[`subscription_data[metadata][${k}]`] = v; }
  if (account.email) form["customer_email"] = account.email;
  const session = await stripeRequest<{ id: string; url: string }>("/checkout/sessions", form, { idempotencyKey: `subdomain-plan-${pending.id}` });
  return { url: session.url };
}

async function applySubscription(db: Db, projectId: string, accountId: string, sub: any, base: Partial<PlanRecord>) {
  const prev: PlanRecord | null = await getRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + accountId);
  if (prev?.subscriptionId && base.subscriptionId === undefined && prev.subscriptionId !== sub.id) return; // an older subscription; ignore
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  const next: PlanRecord = { ...(prev ?? { accountId, planId: "starter", limit: 2, priceCents: 0 }), ...base, accountId, status: String(sub.status), subscriptionId: sub.id, customerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id, periodEnd: end ? new Date(end * 1000).toISOString() : null, cancelAtPeriodEnd: !!sub.cancel_at_period_end, updatedAt: new Date().toISOString() } as PlanRecord;
  await putRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + accountId, next);
}

/** Signed webhook only. Re-reads Stripe so a forged or edited event can never activate a plan. */
export async function applySubdomainEvent(db: Db, type: string, obj: any): Promise<boolean> {
  if (obj?.metadata?.purpose !== "subdomain_plan") return false;
  const { stripeRequest } = await import("./stripe.server");
  const projectId = String(obj.metadata.project_id ?? ""), accountId = String(obj.metadata.account_id ?? "");
  if (!projectId || !accountId) return true;
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const s = await stripeRequest<any>(`/checkout/sessions/${encodeURIComponent(String(obj.id))}`, {}, { method: "GET" });
    const pending: Pending | null = await getRow(db, projectId, SUBDOMAIN_CHECKOUT_PREFIX + String(s.metadata?.checkout_id ?? ""));
    if (!pending || pending.accountId !== accountId || s.metadata?.purpose !== "subdomain_plan") return true;
    if (s.mode !== "subscription" || s.payment_status !== "paid" || s.amount_total !== pending.priceCents || s.currency !== "usd" || !s.subscription) return true;
    const subId = typeof s.subscription === "string" ? s.subscription : s.subscription.id;
    const sub = await stripeRequest<any>(`/subscriptions/${encodeURIComponent(subId)}`, {}, { method: "GET" });
    await applySubscription(db, projectId, accountId, sub, { planId: pending.planId, limit: pending.limit, priceCents: pending.priceCents, email: pending.email ?? null, subscriptionId: sub.id });
    return true;
  }
  if (type.startsWith("customer.subscription.")) {
    const sub = await stripeRequest<any>(`/subscriptions/${encodeURIComponent(String(obj.id))}`, {}, { method: "GET" });
    await applySubscription(db, projectId, accountId, sub, {});
    return true;
  }
  return true;
}

export async function claimSubdomain(db: Db, projectId: string, accountId: string, input: string) {
  const c = checkSubdomainLabel(input);
  if (!c.ok) throw new Error(c.message);
  const plan: PlanRecord | null = await getRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + accountId);
  if (!planIsActive(plan) || !plan) throw new Error("Buy a plan first.");
  const mine = await namesFor(db, projectId, accountId);
  if (remainingSlots(plan.limit, mine.length) <= 0) throw new Error("Your plan is full. Upgrade or remove a subdomain first.");
  // Primary key (project_id, name) makes the name unique even if two people press at once.
  const { error } = await db.from("project_secrets").insert({ project_id: projectId, name: SUBDOMAIN_NAME_PREFIX + c.label, value: JSON.stringify({ label: c.label, accountId, createdAt: new Date().toISOString() }), updated_at: new Date().toISOString() });
  if (error) throw new Error("That subdomain is already taken.");
  // Re-count after writing: simultaneous claims could all pass the earlier check, so the newest extra names are undone.
  const after = await namesFor(db, projectId, accountId);
  if (plan.limit !== null && after.length > plan.limit) {
    await db.from("project_secrets").delete().eq("project_id", projectId).eq("name", SUBDOMAIN_NAME_PREFIX + c.label);
    throw new Error("Your plan is full. Upgrade or remove a subdomain first.");
  }
  return { label: c.label };
}

export async function releaseSubdomain(db: Db, projectId: string, label: string, accountId?: string) {
  const row = await getRow(db, projectId, SUBDOMAIN_NAME_PREFIX + label);
  if (!row || (accountId && row.accountId !== accountId)) throw new Error("Subdomain not found.");
  await db.from("project_secrets").delete().eq("project_id", projectId).eq("name", SUBDOMAIN_NAME_PREFIX + label);
}

/** Stops renewal at the end of the paid year; the plan keeps working until then. */
export async function cancelPlan(db: Db, projectId: string, accountId: string) {
  const plan: PlanRecord | null = await getRow(db, projectId, SUBDOMAIN_PLAN_PREFIX + accountId);
  if (!plan?.subscriptionId) throw new Error("No paid plan to cancel.");
  const { stripeRequest } = await import("./stripe.server");
  const sub = await stripeRequest<any>(`/subscriptions/${encodeURIComponent(plan.subscriptionId)}`, { cancel_at_period_end: "true" });
  await applySubscription(db, projectId, accountId, sub, {});
}

/** Owner view: every account with its plan and subdomains. */
export async function adminUsers(db: Db, projectId: string) {
  const s = await getSubdomainSettings(db, projectId);
  const { data: accounts } = await db.from("project_accounts").select("id,email,display_name,created_at,last_sign_in_at,email_verified").eq("project_id", projectId).order("created_at", { ascending: false }).limit(1000);
  const plans: PlanRecord[] = await listRows(db, projectId, SUBDOMAIN_PLAN_PREFIX);
  const names = await namesFor(db, projectId);
  return {
    baseDomain: s.baseDomain,
    users: (accounts ?? []).map((a: any) => {
      const p = plans.find((x) => x.accountId === a.id);
      return { id: a.id, email: a.email, name: a.display_name, createdAt: a.created_at, lastSignIn: a.last_sign_in_at, verified: !!a.email_verified,
        plan: p ? { planId: p.planId, status: planIsActive(p) ? "active" : p.status, periodEnd: p.periodEnd ?? null, priceCents: p.priceCents, cancelAtPeriodEnd: !!p.cancelAtPeriodEnd } : null,
        subdomains: names.filter((n) => n.accountId === a.id).map((n) => n.label) };
    }),
  };
}
