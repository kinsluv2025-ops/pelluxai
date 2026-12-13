import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { domainPriceSchema } from "@/lib/domain-price";
import { domainBillingSchema, domainCheckoutPricing, domainIntroCoupon } from "@/lib/domain-billing";
import { readTransferSettings, transferSettingsSchema, TRANSFER_SETTINGS_KEY } from "@/lib/domain-transfer-settings";
import { transferRequestSchema, transferRequestStatusSchema } from "@/lib/domain-transfer-request";
import { contactSchema, resaleSettingsSchema } from "@/lib/domain-resale";
import { subdomainSettingsSchema } from "@/lib/subdomain-plans";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const listing = z.object({ id: z.string().uuid().optional(), name: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/), price_cents: domainPriceSchema, renewal_price_cents: domainPriceSchema.nullable().default(null), description: z.string().trim().max(2000), category: z.enum(["Business", "Technology", "AI", "Creative", "Lifestyle", "Finance"]), status: z.enum(["Available", "Sold"]), is_demo: z.boolean() }).refine(v => domainBillingSchema.safeParse(v).success, { message: "Annual renewal price must be at least the first-year price" });
const REGISTRARS = ["namecheap", "godaddy", "dynadot", "porkbun"] as const;
type Registrar = (typeof REGISTRARS)[number];
const REGISTRAR_FIELDS: Record<Registrar, string[]> = {
  namecheap: ["API_USER", "API_KEY", "CLIENT_IP", "SANDBOX", "PROXY"],
  godaddy: ["API_KEY", "API_SECRET", "SANDBOX"],
  dynadot: ["API_KEY"],
  porkbun: ["API_KEY", "SECRET_KEY"],
};
const secretName = (r: Registrar, f: string) => `REGISTRAR_${r.toUpperCase()}_${f}`;

/** Calls one cheap read-only endpoint of the registrar to confirm the saved keys work. */
async function testRegistrar(r: Registrar, v: Record<string, string>): Promise<string> {
  const sandbox = v["SANDBOX"] === "true";
  const signal = AbortSignal.timeout(15000);
  if (r === "namecheap") {
    const host = sandbox ? "api.sandbox.namecheap.com" : "api.namecheap.com";
    const q = new URLSearchParams({ ApiUser: v["API_USER"] ?? "", ApiKey: v["API_KEY"] ?? "", UserName: v["API_USER"] ?? "", ClientIp: v["CLIENT_IP"] ?? "", Command: "namecheap.users.getBalances" });
    const { namecheapFetch } = await import("@/lib/namecheap-fetch.server");
    const text = await namecheapFetch(v, `https://${host}/xml.response?${q}`);
    if (/Status="OK"/i.test(text)) return "Connected to Namecheap";
    throw new Error(text.match(/<Error[^>]*>([^<]+)<\/Error>/)?.[1] ?? "Namecheap rejected the keys");
  }
  if (r === "godaddy") {
    const host = sandbox ? "api.ote-godaddy.com" : "api.godaddy.com";
    const res = await fetch(`https://${host}/v1/domains?limit=1`, { headers: { Authorization: `sso-key ${v["API_KEY"]}:${v["API_SECRET"]}` }, signal });
    if (res.ok) return "Connected to GoDaddy";
    throw new Error(`GoDaddy rejected the keys (${res.status})`);
  }
  if (r === "dynadot") {
    const j: any = await (await fetch(`https://api.dynadot.com/api3.json?key=${encodeURIComponent(v["API_KEY"] ?? "")}&command=account_info`, { signal })).json().catch(() => null);
    const status = j?.AccountInfoResponse?.ResponseCode ?? j?.AccountInfoResponse?.Status;
    if (String(status) === "0" || status === "success") return "Connected to Dynadot";
    throw new Error(j?.AccountInfoResponse?.Error ?? "Dynadot rejected the key");
  }
  const j: any = await (await fetch("https://api.porkbun.com/api/json/v3/ping", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apikey: v["API_KEY"], secretapikey: v["SECRET_KEY"] }), signal })).json().catch(() => null);
  if (j?.status === "SUCCESS") return "Connected to Porkbun";
  throw new Error(j?.message ?? "Porkbun rejected the keys");
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("checkout"), ids: z.array(z.string().uuid()).min(1).max(20), transfer_preference: z.object({ method: z.string().trim().max(40).optional(), registrar: z.string().trim().max(40).optional(), account_identifier: z.string().trim().max(200).optional() }).optional() }),
  z.object({ action: z.literal("transfer_run"), orderId: z.string().uuid() }),
  z.object({ action: z.literal("transfer_update"), orderId: z.string().uuid(), status: z.enum(["Transfer pending", "Ready to push", "Pushed", "Delivered", "Transfer problem"]), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal("orders") }),
  z.object({ action: z.literal("cancel_renewal"), orderId: z.string().uuid() }),
  z.object({ action: z.literal("billing_portal"), orderId: z.string().uuid() }),
  z.object({ action: z.literal("offer"), listingId: z.string().uuid(), amount: z.number().int().min(100).max(100000000), message: z.string().max(2000) }),
  z.object({ action: z.literal("admin") }),
  z.object({ action: z.literal("save"), listing }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
  z.object({ action: z.literal("registrar_status") }),
  z.object({ action: z.literal("email_records"), domain: z.string().trim().max(253) }),
  z.object({ action: z.literal("registrar_save"), registrar: z.enum(REGISTRARS), fields: z.record(z.string(), z.string().trim().max(500)) }),
  z.object({ action: z.literal("registrar_clear"), registrar: z.enum(REGISTRARS) }),
  z.object({ action: z.literal("registrar_test"), registrar: z.enum(REGISTRARS) }),
  z.object({ action: z.literal("registrar_check"), registrar: z.enum(REGISTRARS), kind: z.enum(["availability", "booking", "transfer"]), domain: z.string().trim().max(253) }),
  z.object({ action: z.literal("registrar_register"), registrar: z.literal("namecheap"), domain: z.string().trim().max(253), years: z.number().int().min(1).max(10), contact: z.object({ firstName: z.string().trim().min(1).max(60), lastName: z.string().trim().min(1).max(60), address1: z.string().trim().min(1).max(120), city: z.string().trim().min(1).max(60), state: z.string().trim().min(1).max(60), postalCode: z.string().trim().min(1).max(20), country: z.string().trim().regex(/^[A-Za-z]{2}$/).transform((x) => x.toUpperCase()), phone: z.string().trim().regex(/^\+\d{1,3}\.\d{4,14}$/, "Phone must look like +1.5555551234"), email: z.string().trim().email().max(200) }), confirm: z.literal(true) }),
  z.object({ action: z.literal("registrar_renew"), registrar: z.literal("namecheap"), domain: z.string().trim().max(253), years: z.number().int().min(1).max(10), confirm: z.literal(true) }),
  z.object({ action: z.literal("registrar_transfer"), registrar: z.enum(REGISTRARS), domain: z.string().trim().max(253), authCode: z.string().trim().min(4).max(64), confirm: z.literal(true) }),
  z.object({ action: z.literal("transfer_settings") }),
  z.object({ action: z.literal("resale_settings") }),
  z.object({ action: z.literal("resale_settings_save"), settings: resaleSettingsSchema }),
  z.object({ action: z.literal("resale_orders_admin") }),
  z.object({ action: z.literal("resale_test"), domain: z.string().trim().max(253), provider: resaleSettingsSchema.shape.provider.optional() }),
  z.object({ action: z.literal("resale_quote"), domain: z.string().trim().max(253) }),
  z.object({ action: z.literal("resale_checkout"), domain: z.string().trim().max(253), contact: contactSchema, agree: z.literal(true) }),
  z.object({ action: z.literal("resale_orders") }),
  z.object({ action: z.literal("sub_settings") }),
  z.object({ action: z.literal("sub_settings_save"), settings: subdomainSettingsSchema }),
  z.object({ action: z.literal("sub_users_admin") }),
  z.object({ action: z.literal("sub_release_admin"), label: z.string().trim().max(63) }),
  z.object({ action: z.literal("sub_cancel_admin"), accountId: z.string().uuid() }),
  z.object({ action: z.literal("sub_state") }),
  z.object({ action: z.literal("sub_checkout"), planId: z.enum(["starter", "plus", "unlimited"]) }),
  z.object({ action: z.literal("sub_claim"), label: z.string().trim().max(63) }),
  z.object({ action: z.literal("sub_release"), label: z.string().trim().max(63) }),
  z.object({ action: z.literal("sub_cancel") }),
  z.object({ action: z.literal("transfer_settings_save"), settings: transferSettingsSchema }),
  z.object({ action: z.literal("transfer_request"), request: transferRequestSchema }),
  z.object({ action: z.literal("transfer_requests"), page: z.number().int().min(0).max(10000).default(0) }),
  z.object({ action: z.literal("transfer_requests_admin"), page: z.number().int().min(0).max(10000).default(0) }),
  z.object({ action: z.literal("transfer_request_review"), requestId: z.string().uuid(), status: transferRequestStatusSchema }),
]).and(z.object({ token: z.string().min(10).max(200).optional() }));

function publicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Catalog unavailable");
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => {
    const headers = new Headers(init?.headers);
    if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  } } });
}

export const Route = createFileRoute("/api/public/domains/$projectId")({
  server: { handlers: {
    OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
    GET: async ({ params }) => {
      if (!z.string().uuid().safeParse(params.projectId).success) return json({ error: "Unknown marketplace" }, 404);
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.from("domain_listings").select("id,name,price_cents,renewal_price_cents,description,category,status,is_demo").eq("project_id", params.projectId).order("created_at");
        if (error) throw error;
        return json({ listings: data ?? [] });
      } catch { return json({ error: "Could not load domains" }, 503); }
    },
    POST: async ({ request, params }) => {
      if (!z.string().uuid().safeParse(params.projectId).success) return json({ error: "Unknown marketplace" }, 404);
      const parsed = schema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
      const token = request.headers.get("authorization")?.replace(/^Bearer /, "") || parsed.data.token || "";
      if (!token) return json({ error: "Sign in to GetDomains with your Pellux AI email first" }, 401);
      const d = parsed.data;
      try {
        if (d.action === "sub_settings" || d.action === "sub_settings_save" || d.action === "sub_users_admin" || d.action === "sub_release_admin" || d.action === "sub_cancel_admin" || d.action === "resale_settings" || d.action === "resale_settings_save" || d.action === "resale_orders_admin" || d.action === "resale_test" || d.action === "email_records" || d.action === "admin" || d.action === "save" || d.action === "delete" || d.action === "cancel_renewal" || d.action === "registrar_status" || d.action === "registrar_save" || d.action === "registrar_clear" || d.action === "registrar_test" || d.action === "registrar_check" || d.action === "registrar_transfer" || d.action === "registrar_register" || d.action === "registrar_renew" || d.action === "transfer_run" || d.action === "transfer_update" || d.action === "transfer_settings" || d.action === "transfer_settings_save" || d.action === "transfer_requests_admin" || d.action === "transfer_request_review") {
          const client = publicClient();
          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
          const { data: identity } = await client.auth.getUser(token).catch(() => ({ data: { user: null } }));
          if (identity.user) {
            // Project ownership is checked with the caller's authenticated client, not browser state.
            const url = process.env["SUPABASE_URL"];
            const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
            if (!url || !key) throw new Error("Service unavailable");
            const owner = createClient<Database>(url, key, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
            const { data: project } = await owner.from("projects").select("id").eq("id", params.projectId).eq("user_id", identity.user.id).maybeSingle();
            if (!project) return json({ error: "Only the marketplace owner can manage domains" }, 403);
          } else {
            // Owner signed in to the marketplace itself with their verified Pellux AI email.
            const { getSessionUser } = await import("@/lib/project-auth.server");
            const { checkAppAdmin } = await import("@/lib/app-admin.server");
            const member = await getSessionUser(params.projectId, token);
            if (!member) return json({ error: "Sign in to GetDomains with your Pellux AI email to manage domains" }, 401);
            if (!(await checkAppAdmin(db, params.projectId, member.id))) return json({ error: "Only the marketplace owner can manage domains" }, 403);
          }
          if (d.action === "sub_settings" || d.action === "sub_settings_save" || d.action === "sub_users_admin" || d.action === "sub_release_admin" || d.action === "sub_cancel_admin") {
            const sp = await import("@/lib/subdomain-plans.server");
            if (d.action === "sub_settings_save") await sp.saveSubdomainSettings(db, params.projectId, d.settings);
            if (d.action === "sub_release_admin") await sp.releaseSubdomain(db, params.projectId, d.label.toLowerCase());
            if (d.action === "sub_cancel_admin") await sp.cancelPlan(db, params.projectId, d.accountId);
            if (d.action === "sub_settings" || d.action === "sub_settings_save") return json({ settings: await sp.getSubdomainSettings(db, params.projectId) });
            return json(await sp.adminUsers(db, params.projectId));
          }
          if (d.action === "resale_test") {
            const rs = await import("@/lib/domain-resale.server");
            const domain = d.domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
            if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return json({ error: "Enter a domain like example.com" }, 400);
            return json(await rs.testResale(db, params.projectId, domain, d.provider));
          }
          if (d.action === "resale_settings" || d.action === "resale_settings_save" || d.action === "resale_orders_admin") {
            const rs = await import("@/lib/domain-resale.server");
            if (d.action === "resale_settings_save") await rs.saveResaleSettings(db, params.projectId, d.settings);
            if (d.action === "resale_orders_admin") return json({ orders: await rs.listOrders(db, params.projectId) });
            return json({ settings: await rs.getResaleSettings(db, params.projectId) });
          }
          if (d.action === "email_records") {
            // Owner-only: fresh public DNS reads plus the email service's required records when the domain is connected there.
            const { domainRecords } = await import("@/lib/luxmail-management.server");
            return json(await domainRecords(d.domain, process.env["RESEND_API_KEY"] ?? null, false));
          }
          if (d.action === "transfer_requests_admin") {
            const { listTransferRequests } = await import("@/lib/domain-transfer-requests.server");
            return json(await listTransferRequests(db, params.projectId, d.page));
          }
          if (d.action === "transfer_request_review") {
            const { data: changed, error } = await (db as any).from("domain_transfer_requests").update({ status: d.status, updated_at: new Date().toISOString() })
              .eq("project_id", params.projectId).eq("id", d.requestId).neq("status", "Closed").select("id");
            if (error || !changed?.length) throw new Error("This request is closed or unavailable; closed requests cannot be changed.");
            return json({ ok: true });
          }
          if (d.action === "transfer_settings" || d.action === "transfer_settings_save") {
            const sdb = db as any;
            if (d.action === "transfer_settings_save") {
              const { error } = await sdb.from("project_secrets").upsert({ project_id: params.projectId, name: TRANSFER_SETTINGS_KEY, value: JSON.stringify(d.settings), updated_at: new Date().toISOString() }, { onConflict: "project_id,name" });
              if (error) throw new Error("Could not save receiving registrar");
              return json({ ok: true });
            }
            const { data: row, error } = await sdb.from("project_secrets").select("value").eq("project_id", params.projectId).eq("name", TRANSFER_SETTINGS_KEY).maybeSingle();
            if (error) throw new Error("Could not load receiving registrar");
            return json({ settings: readTransferSettings(row?.value), executionAvailable: false });
          }
          if (d.action === "registrar_status" || d.action === "registrar_save" || d.action === "registrar_clear" || d.action === "registrar_test" || d.action === "registrar_check" || d.action === "registrar_transfer" || d.action === "registrar_register" || d.action === "registrar_renew") {
            // Registrar keys are stored service-role-only and only masked previews are returned.
            const sdb = db as any;
            const load = async (r: Registrar) => {
              const { data: rows } = await sdb.from("project_secrets").select("name,value").eq("project_id", params.projectId).in("name", REGISTRAR_FIELDS[r].map((f) => secretName(r, f)));
              const out: Record<string, string> = {};
              for (const row of rows ?? []) out[String(row.name).slice(secretName(r, "").length)] = row.value;
              return out;
            };
            if (d.action === "registrar_save") {
              const rows = REGISTRAR_FIELDS[d.registrar].filter((f) => d.fields[f]).map((f) => ({ project_id: params.projectId, name: secretName(d.registrar, f), value: d.fields[f], updated_at: new Date().toISOString() }));
              if (rows.length) { const { error } = await sdb.from("project_secrets").upsert(rows, { onConflict: "project_id,name" }); if (error) throw new Error("Could not save registrar keys"); }
              return json({ ok: true });
            }
            if (d.action === "registrar_clear") {
              await sdb.from("project_secrets").delete().eq("project_id", params.projectId).in("name", REGISTRAR_FIELDS[d.registrar].map((f) => secretName(d.registrar, f)));
              return json({ ok: true });
            }
            if (d.action === "registrar_test") {
              const v = await load(d.registrar);
              const missing = REGISTRAR_FIELDS[d.registrar].filter((f) => f !== "SANDBOX" && f !== "PROXY" && !v[f]);
              if (missing.length) return json({ ok: false, message: `Missing: ${missing.join(", ")}` });
              try { return json({ ok: true, message: await testRegistrar(d.registrar, v) }); }
              catch (e) { return json({ ok: false, message: e instanceof Error ? e.message.slice(0, 200) : "Connection failed" }); }
            }
            if (d.action === "registrar_check") {
              const { cleanDomain } = await import("@/lib/registrar-checks");
              const domain = cleanDomain(d.domain);
              if (!domain) return json({ ok: false, message: "Enter a valid domain, such as example.com." });
              const v = await load(d.registrar);
              const missing = REGISTRAR_FIELDS[d.registrar].filter((f) => f !== "SANDBOX" && f !== "PROXY" && !v[f]);
              if (missing.length) return json({ ok: false, message: `Save the registrar keys first (missing: ${missing.join(", ")}).` });
              const { checkAvailability, checkTransfer } = await import("@/lib/registrar-checks.server");
              try {
                if (d.kind === "transfer") return json({ ok: true, kind: d.kind, transfer: await checkTransfer(domain), quote: await checkAvailability(d.registrar, v, domain).catch(() => null) });
                return json({ ok: true, kind: d.kind, quote: await checkAvailability(d.registrar, v, domain) });
              } catch (e) { return json({ ok: false, message: e instanceof Error ? e.message.slice(0, 200) : "Check failed" }); }
            }
            if (d.action === "registrar_register" || d.action === "registrar_renew") {
              const { cleanDomain } = await import("@/lib/registrar-checks");
              const domain = cleanDomain(d.domain);
              if (!domain) return json({ ok: false, message: "Enter a valid domain, such as example.com." });
              const v = await load("namecheap");
              const missing = ["API_USER", "API_KEY", "CLIENT_IP"].filter((f) => !v[f]);
              if (missing.length) return json({ ok: false, message: `Save the Namecheap keys first (missing: ${missing.join(", ")}).` });
              const { checkAvailability, registerNamecheap, renewNamecheap } = await import("@/lib/registrar-checks.server");
              try {
                if (d.action === "registrar_register") {
                  const quote = await checkAvailability("namecheap", v, domain);
                  if (!quote.available) return json({ ok: false, message: `${domain} is not available to register. Nothing was ordered.` });
                  return json(await registerNamecheap(v, domain, d.years, d.contact));
                }
                return json(await renewNamecheap(v, domain, d.years));
              } catch { return json({ ok: false, message: "Namecheap did not answer. Check your Namecheap account before retrying so the order is not placed twice." }); }
            }
            if (d.action === "registrar_transfer") {
              const { cleanDomain, cleanAuthCode, TRANSFER_CAPABLE } = await import("@/lib/registrar-checks");
              const domain = cleanDomain(d.domain); const code = cleanAuthCode(d.authCode);
              if (!domain) return json({ ok: false, message: "Enter a valid domain, such as example.com." });
              if (!code) return json({ ok: false, message: "Enter the authorization (EPP) code exactly as the current registrar gave it." });
              if (!(TRANSFER_CAPABLE as readonly string[]).includes(d.registrar)) return json({ ok: false, message: "Live transfers are available with Namecheap or Dynadot keys. This registrar's API needs extra contact and consent details that are not supported yet." });
              const v = await load(d.registrar);
              const missing = REGISTRAR_FIELDS[d.registrar].filter((f) => f !== "SANDBOX" && f !== "PROXY" && !v[f]);
              if (missing.length) return json({ ok: false, message: `Save the registrar keys first (missing: ${missing.join(", ")}).` });
              const { checkTransfer, startTransfer } = await import("@/lib/registrar-checks.server");
              try {
                const elig = await checkTransfer(domain);
                if (!elig.eligible) return json({ ok: false, message: "Not eligible yet: " + elig.reasons.join(" ") });
                return json(await startTransfer(d.registrar as "namecheap" | "dynadot", v, domain, code));
              } catch { return json({ ok: false, message: "The registrar did not answer. Check its account before retrying so the transfer is not ordered twice." }); }
            }
            const status: Record<string, Record<string, string>> = {};
            for (const r of REGISTRARS) { const v = await load(r); status[r] = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, k === "SANDBOX" || k === "CLIENT_IP" ? val : "Saved"])); }
            return json({ registrars: status });
          }
          if (d.action === "transfer_run") {
            const { runDomainTransfer } = await import("@/lib/domain-transfer.server");
            return json(await runDomainTransfer(db, params.projectId, d.orderId));
          }
          if (d.action === "cancel_renewal") {
            const { data: order } = await db.from("domain_orders").select("stripe_subscription_id").eq("id", d.orderId).eq("project_id", params.projectId).eq("status", "paid").maybeSingle();
            if (!order?.stripe_subscription_id) throw new Error("No annual billing subscription for this order");
            const { stripeRequest } = await import("@/lib/stripe.server");
            await stripeRequest(`/subscriptions/${encodeURIComponent(order.stripe_subscription_id)}`, { cancel_at_period_end: "true" });
            const { syncDomainSubscription } = await import("@/lib/domain-billing.server");
            await syncDomainSubscription(db, order.stripe_subscription_id);
            return json({ ok: true });
          }
          if (d.action === "transfer_update") {
            const { error } = await db.from("domain_orders").update({ transfer_status: d.status, transfer_updated_at: new Date().toISOString(), ...(d.note !== undefined ? { transfer_note: d.note } : {}) }).eq("id", d.orderId).eq("project_id", params.projectId).eq("status", "paid");
            if (error) throw new Error("Could not update transfer");
            return json({ ok: true });
          }
          if (d.action === "admin") {
            const [domains, orders, offers] = await Promise.all([
              db.from("domain_listings").select("*").eq("project_id", params.projectId).order("created_at"),
              db.from("domain_orders").select("*,domain_order_items(*)").eq("project_id", params.projectId).order("created_at", { ascending: false }),
              db.from("domain_offers").select("*").eq("project_id", params.projectId).order("created_at", { ascending: false }),
            ]);
            if (domains.error || orders.error || offers.error) throw new Error("Could not load marketplace");
            return json({ listings: domains.data, orders: orders.data, offers: offers.data });
          }
          const unreserved = `reserved_order.is.null,reserved_until.lt.${new Date().toISOString()}`;
          if (d.action === "delete") {
            const { error, data } = await db.from("domain_listings").delete().eq("id", d.id).eq("project_id", params.projectId).eq("status", "Available").or(unreserved).select("id");
            if (error || !data?.length) throw new Error("Purchased or reserved domains cannot be deleted");
          } else {
            const { id, ...values } = d.listing;
            const result = id
              ? await db.from("domain_listings").update({ ...values, reserved_order: null, reserved_until: null }).eq("id", id).eq("project_id", params.projectId).or(unreserved).select("id")
              : await db.from("domain_listings").insert({ ...values, project_id: params.projectId }).select("id");
            if (result.error || !result.data?.length) throw new Error("Could not save domain; check duplicate names or active reservations");
          }
          return json({ ok: true });
        }
        const { getSessionUser } = await import("@/lib/project-auth.server");
        const user = await getSessionUser(params.projectId, token);
        if (!user) return json({ error: "Sign in to your buyer account first" }, 401);
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        if (d.action === "sub_state" || d.action === "sub_checkout" || d.action === "sub_claim" || d.action === "sub_release" || d.action === "sub_cancel") {
          const sp = await import("@/lib/subdomain-plans.server");
          if (d.action === "sub_checkout") {
            const { data: project } = await db.from("projects").select("published_slug, custom_domain, custom_domain_verified").eq("id", params.projectId).maybeSingle();
            const appUrl = `${checkoutOrigin(request, project)}/p/${project?.published_slug ?? "ydm"}`;
            return json(await sp.startPlanCheckout(db, params.projectId, { id: user.id, email: (user as { email?: string | null }).email ?? null }, d.planId, appUrl));
          }
          if (d.action === "sub_claim") await sp.claimSubdomain(db, params.projectId, user.id, d.label);
          if (d.action === "sub_release") await sp.releaseSubdomain(db, params.projectId, d.label.toLowerCase(), user.id);
          if (d.action === "sub_cancel") await sp.cancelPlan(db, params.projectId, user.id);
          return json(await sp.buyerState(db, params.projectId, user.id));
        }
        if (d.action === "resale_quote" || d.action === "resale_checkout" || d.action === "resale_orders") {
          const { cleanDomain } = await import("@/lib/registrar-checks");
          const rs = await import("@/lib/domain-resale.server");
          if (d.action === "resale_orders") return json({ orders: await rs.listOrders(db, params.projectId, user.id) });
          const domain = cleanDomain(d.domain);
          if (!domain) return json({ ok: false, message: "Enter a full domain name, such as mybrand.com." });
          if (d.action === "resale_quote") {
            try { const { costUsd: _cost, ...q } = await rs.quoteDomain(db, params.projectId, domain) as any; return json(q); }
            catch { return json({ ok: false, message: "The domain service did not answer. Try again in a moment." }); }
          }
          const { data: project } = await db.from("projects").select("published_slug, custom_domain, custom_domain_verified").eq("id", params.projectId).maybeSingle();
          const appUrl = `${checkoutOrigin(request, project)}/p/${project?.published_slug ?? "ydm"}`;
          return json(await rs.startCheckout(db, params.projectId, { id: user.id, email: (user as { email?: string | null }).email ?? null }, domain, d.contact, appUrl));
        }
        if (d.action === "transfer_request") {
          const { saveTransferRequest } = await import("@/lib/domain-transfer-requests.server");
          const saved = await saveTransferRequest(db, params.projectId, user, d.request);
          const { notifyNewTransferRequest } = await import("@/lib/domain-transfer-notifications.server");
          const ownerNotification = await notifyNewTransferRequest(db, params.projectId, user, saved);
          return json({ ...saved, ownerNotification });
        }
        if (d.action === "transfer_requests") {
          const { listTransferRequests } = await import("@/lib/domain-transfer-requests.server");
          return json(await listTransferRequests(db, params.projectId, d.page, user.id));
        }
        if (d.action === "billing_portal") {
          const { data: order } = await db.from("domain_orders").select("stripe_customer_id,stripe_subscription_id").eq("id", d.orderId).eq("project_id", params.projectId).eq("account_id", user.id).eq("status", "paid").maybeSingle();
          if (!order?.stripe_customer_id || !order.stripe_subscription_id) throw new Error("No annual billing subscription for this order");
          const { stripeRequest } = await import("@/lib/stripe.server");
          const { data: project } = await db.from("projects").select("published_slug, custom_domain, custom_domain_verified").eq("id", params.projectId).maybeSingle();
          const configuration = await stripeRequest<{ id: string }>("/billing_portal/configurations", { "business_profile[headline]": "Manage your Pellux Domains annual billing", "features[payment_method_update][enabled]": "true", "features[invoice_history][enabled]": "true", "features[subscription_cancel][enabled]": "true", "features[subscription_cancel][mode]": "at_period_end", "features[subscription_cancel][proration_behavior]": "none" }, { idempotencyKey: "pellux-domain-portal-v1" });
          const portal = await stripeRequest<{ url: string }>("/billing_portal/sessions", { customer: order.stripe_customer_id, configuration: configuration.id, return_url: `${checkoutOrigin(request, project)}/p/${project?.published_slug ?? "pellux-domains"}` });
          return json({ url: portal.url });
        }
        if (d.action === "orders") {
          const { data: orders, error } = await db.from("domain_orders").select("*,domain_order_items(*)").eq("project_id", params.projectId).eq("account_id", user.id).order("created_at", { ascending: false });
          if (error) throw new Error("Could not load orders");
          return json({ orders });
        }
        if (d.action === "offer") {
          const { data: domain } = await db.from("domain_listings").select("id,name,status,is_demo").eq("id", d.listingId).eq("project_id", params.projectId).maybeSingle();
          if (!domain || domain.status !== "Available") throw new Error("This domain is no longer available");
          if (domain.is_demo) throw new Error("This is a sample domain. Offers open when the owner adds real domains.");
          const { data: offer, error } = await db.from("domain_offers").insert({ project_id: params.projectId, listing_id: d.listingId, account_id: user.id, amount_cents: d.amount, message: d.message }).select("id").single();
          if (error) throw new Error("Could not submit offer");
          try {
            const { data: project } = await db.from("projects").select("user_id").eq("id", params.projectId).maybeSingle();
            const { data: owner } = project ? await db.auth.admin.getUserById(project.user_id) : { data: null };
            const ownerEmail = owner?.user?.email;
            if (ownerEmail) {
              const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
              const u = user as { email?: string | null; display_name?: string | null; displayName?: string | null };
              await sendTemplateEmail("domain-offer", ownerEmail, {
                templateData: { domain: domain.name, amount: `$${(d.amount / 100).toLocaleString("en-US")}`, buyerName: u.display_name ?? u.displayName ?? "", buyerEmail: u.email ?? "", message: d.message },
                idempotencyKey: `domain-offer-${offer.id}`,
                ...(u.email ? { replyTo: u.email } : {}),
              });
            }
          } catch (e) { console.error("Offer email failed", e instanceof Error ? e.name : "unknown"); }
          return json({ ok: true });
        }
        const { stripeSecretKey, stripeWebhookSecret, stripeRequest } = await import("@/lib/stripe.server");
        if (!(await stripeSecretKey())) throw new Error("Stripe needs a valid secret key in Pellux Admin → Providers before checkout can open.");
        const { data: orderId, error } = await db.rpc("reserve_domain_order", { p_project: params.projectId, p_account: user.id, p_ids: [...new Set(d.ids)] });
        if (error || !orderId) throw new Error(error?.message ?? "Could not reserve domains");
        try {
          const tp = d.transfer_preference;
          if (tp) await db.from("domain_orders").update({ transfer_method: tp.method ?? null, transfer_registrar: tp.registrar?.toLowerCase() ?? null, transfer_account: tp.account_identifier || null }).eq("id", orderId);
          const { data: items, error: itemError } = await db.from("domain_order_items").select("name,price_cents,renewal_price_cents").eq("order_id", orderId);
          if (itemError || !items?.length) throw new Error("Could not load order");
          const { data: project } = await db.from("projects").select("published_slug, custom_domain, custom_domain_verified").eq("id", params.projectId).maybeSingle();
          const origin = checkoutOrigin(request, project);
          const appUrl = `${origin}/p/${project?.published_slug ?? "pellux-domains"}`;
          const pricing = domainCheckoutPricing(items);
          if (pricing.recurring && !(await stripeWebhookSecret())) throw new Error("Save the Stripe webhook signing secret in Admin → Payments before enabling annual billing.");
          const form: Record<string, string> = { ...pricing.form, success_url: `${appUrl}?checkout=success`, cancel_url: `${appUrl}?checkout=cancelled`, "metadata[domain_order_id]": orderId, "expires_at": String(Math.floor(Date.now()/1000)+1800) };
          if (pricing.recurring) {
            form["subscription_data[metadata][domain_order_id]"] = orderId;
            if (pricing.discount > 0) {
              const coupon = await stripeRequest<{ id: string }>("/coupons", domainIntroCoupon(pricing.discount), { idempotencyKey: `domain-promo-${orderId}` });
              form["discounts[0][coupon]"] = coupon.id;
            }
          }
          if (user.email) form["customer_email"] = user.email;
          const session = await stripeRequest<{ id: string; url: string }>("/checkout/sessions", form, { idempotencyKey: `domain-checkout-${orderId}` });
          const { error: saved } = await db.from("domain_orders").update({ stripe_session_id: session.id }).eq("id", orderId);
          if (saved) throw new Error("Could not save checkout; please contact the seller");
          return json({ url: session.url });
        } catch (e) {
          await db.from("domain_orders").update({ status: "cancelled" }).eq("id", orderId).eq("status", "pending");
          await db.from("domain_listings").update({ reserved_order: null, reserved_until: null }).eq("reserved_order", orderId);
          throw e;
        }
      } catch (e) { return json({ error: e instanceof Error ? e.message : "Marketplace request failed" }, 400); }
    },
  } },
});
/** Return address for Stripe pages: only Pellux hosts or the project's verified custom domain, never a caller-chosen Host. */
function checkoutOrigin(request: Request, project: { custom_domain?: string | null; custom_domain_verified?: boolean | null } | null | undefined) {
  let host = "";
  try { host = new URL(request.url).hostname.toLowerCase(); } catch { /* fall back */ }
  const custom = project?.custom_domain_verified ? String(project.custom_domain ?? "").toLowerCase() : "";
  const ok = host === "pelluxai.com" || host === "www.pelluxai.com" || host.endsWith(".pelluxai.com") || host === "pelluxai.lovable.app" || host.endsWith("--ab70373c-a874-4b08-b453-633e9087857c.lovable.app") || (!!custom && (host === custom || host === `www.${custom}`));
  return ok ? `https://${host}` : "https://pelluxai.com";
}
