import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const listing = z.object({ id: z.string().uuid().optional(), name: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/), price_cents: z.number().int().min(100).max(100000000), description: z.string().trim().max(2000), category: z.enum(["Business", "Technology", "AI", "Creative", "Lifestyle", "Finance"]), status: z.enum(["Available", "Sold"]), is_demo: z.boolean() });
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("checkout"), ids: z.array(z.string().uuid()).min(1).max(20) }),
  z.object({ action: z.literal("orders") }),
  z.object({ action: z.literal("offer"), listingId: z.string().uuid(), amount: z.number().int().min(100).max(100000000), message: z.string().max(2000) }),
  z.object({ action: z.literal("admin") }),
  z.object({ action: z.literal("save"), listing }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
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
        const { data, error } = await supabaseAdmin.from("domain_listings").select("id,name,price_cents,description,category,status,is_demo").eq("project_id", params.projectId).order("created_at");
        if (error) throw error;
        return json({ listings: data ?? [] });
      } catch { return json({ error: "Could not load domains" }, 503); }
    },
    POST: async ({ request, params }) => {
      if (!z.string().uuid().safeParse(params.projectId).success) return json({ error: "Unknown marketplace" }, 404);
      const parsed = schema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, 400);
      const token = request.headers.get("authorization")?.replace(/^Bearer /, "") || parsed.data.token || "";
      if (!token) return json({ error: "Sign in first" }, 401);
      const d = parsed.data;
      try {
        if (d.action === "admin" || d.action === "save" || d.action === "delete") {
          const client = publicClient();
          const { data: identity } = await client.auth.getUser(token);
          if (!identity.user) return json({ error: "Sign in to Pellux AI to manage your domains" }, 401);
          // Project ownership is checked with the caller's authenticated client, not browser state.
          const url = process.env["SUPABASE_URL"];
          const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
          if (!url || !key) throw new Error("Service unavailable");
          const owner = createClient<Database>(url, key, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
          const { data: project } = await owner.from("projects").select("id").eq("id", params.projectId).eq("user_id", identity.user.id).maybeSingle();
          if (!project) return json({ error: "Only the marketplace owner can manage domains" }, 403);
          const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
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
        const { stripeSecretKey, stripeRequest } = await import("@/lib/stripe.server");
        if (!(await stripeSecretKey())) throw new Error("Stripe needs a valid secret key in Pellux Admin → Providers before checkout can open.");
        const { data: orderId, error } = await db.rpc("reserve_domain_order", { p_project: params.projectId, p_account: user.id, p_ids: [...new Set(d.ids)] });
        if (error || !orderId) throw new Error(error?.message ?? "Could not reserve domains");
        try {
          const { data: items, error: itemError } = await db.from("domain_order_items").select("name,price_cents").eq("order_id", orderId);
          if (itemError || !items?.length) throw new Error("Could not load order");
          const { data: project } = await db.from("projects").select("published_slug").eq("id", params.projectId).maybeSingle();
          const origin = new URL(request.url).origin;
          const appUrl = `${origin}/p/${project?.published_slug ?? "pellux-domains"}`;
          const form: Record<string, string> = { mode: "payment", success_url: `${appUrl}?checkout=success`, cancel_url: `${appUrl}?checkout=cancelled`, "metadata[domain_order_id]": orderId, "expires_at": String(Math.floor(Date.now()/1000)+1800) };
          if (user.email) form["customer_email"] = user.email;
          items.forEach((item, i) => {
            form[`line_items[${i}][price_data][currency]`] = "usd";
            form[`line_items[${i}][price_data][unit_amount]`] = String(item.price_cents);
            form[`line_items[${i}][price_data][product_data][name]`] = item.name;
            form[`line_items[${i}][quantity]`] = "1";
          });
          const session = await stripeRequest<{ id: string; url: string }>("/checkout/sessions", form);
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