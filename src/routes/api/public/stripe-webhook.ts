// Stripe calls this endpoint when a payment completes. The signature is
// verified before anything is written, so nobody can grant themselves credits.
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { stripeWebhookSecret, verifyStripeSignature } = await import("@/lib/stripe.server");

        const raw = await request.text();
        const secret = await stripeWebhookSecret();
        if (!secret) return new Response("Webhook secret not configured", { status: 503 });

        const valid = await verifyStripeSignature(
          raw,
          request.headers.get("stripe-signature"),
          secret,
        );
        if (!valid) return new Response("Invalid signature", { status: 401 });

        let event: {
          type?: string;
          data?: { object?: Record<string, unknown> };
        };
        try {
          event = JSON.parse(raw);
        } catch {
          return new Response("Invalid payload", { status: 400 });
        }

        const obj = event.data?.object ?? {};
        // Yearly subdomain plans: activated only from Stripe state re-read here.
        if ((obj["metadata"] as Record<string, string> | undefined)?.["purpose"] === "subdomain_plan") {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { applySubdomainEvent } = await import("@/lib/subdomain-plans.server");
            await applySubdomainEvent(supabaseAdmin, event.type ?? "", obj);
            return new Response("ok");
          } catch { return new Response("Subdomain plan needs retry", { status: 503 }); }
        }
        if (["checkout.session.completed", "checkout.session.async_payment_succeeded", "customer.subscription.updated", "customer.subscription.deleted", "invoice.paid", "invoice.payment_failed"].includes(event.type ?? "")) {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { applyMailBillingEvent } = await import("@/lib/luxmail-billing.server");
            if (await applyMailBillingEvent(supabaseAdmin,event.type ?? "",obj)) return new Response("ok");
          } catch { return new Response("Mail billing needs retry", { status: 503 }); }
        }

        // New domain registrations sold through a project: re-read from Stripe, registered once, refunded on a clear refusal.
        if ((event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") && (obj["metadata"] as Record<string, string> | undefined)?.["purpose"] === "domain_resale") {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { fulfillResale } = await import("@/lib/domain-resale.server");
            await fulfillResale(supabaseAdmin, obj["id"]);
            return new Response("ok");
          } catch { return new Response("Domain registration needs retry", { status: 503 }); }
        }

        // Domain purchases are fulfilled only from this signed Stripe event.
        if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
          const { paidDomainSession } = await import("@/lib/domain-payment");
          const payment = paidDomainSession(obj);
          if (payment) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { error } = await supabaseAdmin.rpc("complete_domain_order", payment);
            if (error) return new Response("Domain fulfillment needs retry", { status: 500 });
            const { data: items, error: itemError } = await supabaseAdmin.from("domain_order_items").select("renewal_price_cents").eq("order_id", payment.p_order);
            if (itemError) return new Response("Domain billing needs retry", { status: 500 });
            if (items?.some(item => item.renewal_price_cents !== null)) {
              const { stripeObjectId } = await import("@/lib/domain-billing");
              const subscriptionId = stripeObjectId(obj["subscription"]);
              const customerId = stripeObjectId(obj["customer"]);
              if (obj["mode"] !== "subscription" || !subscriptionId || !customerId) return new Response("Domain billing mismatch", { status: 500 });
              const { error: linked } = await supabaseAdmin.from("domain_orders").update({ stripe_subscription_id: subscriptionId, stripe_customer_id: customerId }).eq("id", payment.p_order).eq("stripe_session_id", payment.p_session);
              if (linked) return new Response("Domain billing needs retry", { status: 500 });
              try {
                const { syncDomainSubscription } = await import("@/lib/domain-billing.server");
                await syncDomainSubscription(supabaseAdmin, subscriptionId);
              } catch { return new Response("Domain billing needs retry", { status: 500 }); }
              // Annual billing does not push ownership out of the seller's registrar account.
              return new Response("ok", { status: 200 });
            }
            try {
              const { data: o } = await supabaseAdmin.from("domain_orders").select("project_id").eq("id", payment.p_order).maybeSingle();
              const { runDomainTransfer } = await import("@/lib/domain-transfer.server");
              if (o) await runDomainTransfer(supabaseAdmin, o.project_id, payment.p_order);
            } catch { console.error("Domain transfer step failed"); }
            return new Response("ok", { status: 200 });
          }
          if ((obj["metadata"] as Record<string, string> | undefined)?.["domain_order_id"]) {
            return new Response("Awaiting confirmed payment", { status: 200 });
          }
        }

        const { domainEventSubscription } = await import("@/lib/domain-billing");
        const domainSubscriptionId = domainEventSubscription(event.type ?? "", obj);
        if (domainSubscriptionId) {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { syncDomainSubscription } = await import("@/lib/domain-billing.server");
            if (await syncDomainSubscription(supabaseAdmin, domainSubscriptionId)) return new Response("ok", { status: 200 });
          } catch { return new Response("Domain billing needs retry", { status: 500 }); }
          if ((obj["metadata"] as Record<string, string> | undefined)?.["domain_order_id"]) return new Response("Awaiting domain checkout", { status: 200 });
        }

        // Monthly developer plan lifecycle.
        if (
          event.type === "customer.subscription.created" ||
          event.type === "customer.subscription.updated" ||
          event.type === "customer.subscription.deleted"
        ) {
          const meta = (obj["metadata"] ?? {}) as Record<string, string>;
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let subUserId = meta["user_id"];
          if (!subUserId) {
            // Buy-button subscriptions: find the user linked at checkout.
            const { data: linked } = await supabaseAdmin
              .from("developer_subscriptions")
              .select("user_id")
              .eq("stripe_subscription_id", String(obj["id"] ?? ""))
              .maybeSingle();
            subUserId = linked?.user_id;
          }
          if (!subUserId) return new Response("no user", { status: 200 });
          const raw = String(obj["status"] ?? "");
          const status =
            event.type === "customer.subscription.deleted"
              ? "canceled"
              : raw === "active" || raw === "trialing"
                ? "active"
                : raw || "pending";
          const end = Number(
            obj["current_period_end"] ??
              ((obj["items"] as { data?: Array<{ current_period_end?: number }> } | undefined)?.data?.[0]
                ?.current_period_end ?? 0),
          );
          await supabaseAdmin.from("developer_subscriptions").upsert({
            user_id: subUserId,
            status,
            plan: meta["plan"] ?? "livekit_month",
            stripe_subscription_id: String(obj["id"] ?? ""),
            stripe_customer_id: String(obj["customer"] ?? ""),
            current_period_end: end ? new Date(end * 1000).toISOString() : null,
            updated_at: new Date().toISOString(),
          });
          if (status !== "active") {
            try {
              const { closeUserLiveKitRooms } = await import("@/lib/livekit.server");
              await closeUserLiveKitRooms(subUserId);
            } catch {
              console.error("[stripe] could not close live rooms after cancellation");
            }
          }
          return new Response("ok", { status: 200 });
        }

        // Money returned to the buyer takes the matching top-up credits back, once per refunded amount.
        {
          const { creditReversal } = await import("@/lib/credit-payment");
          const reversal = creditReversal(event.type, obj);
          if (reversal) {
            try {
              const { stripeRequest } = await import("@/lib/stripe.server");
              const found = await stripeRequest<{ data?: Array<{ id?: string; mode?: string }> }>(
                `/checkout/sessions?payment_intent=${encodeURIComponent(reversal.paymentIntent)}&limit=1`, {}, { method: "GET" });
              const checkout = found.data?.[0];
              if (checkout?.id && checkout.mode === "payment") {
                const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
                const { error } = await (supabaseAdmin as any).rpc("reverse_credit_purchase", { _session_id: checkout.id, _fraction: reversal.fraction });
                if (error) return new Response("Credit reversal needs retry", { status: 503 });
              }
            } catch { return new Response("Credit reversal needs retry", { status: 503 }); }
            return new Response("ok", { status: 200 });
          }
        }

        if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
          return new Response("ignored", { status: 200 });
        }

        const session = obj;
        if ((session["mode"] as string) === "subscription") {
          // Finishing checkout is not payment: access waits for a settled first payment (or a trial with nothing due).
          const { settledSubscriptionCheckout } = await import("@/lib/credit-payment");
          if (!settledSubscriptionCheckout(event.type, session)) return new Response("Awaiting confirmed payment", { status: 200 });
          const refUser = String(session["client_reference_id"] ?? "");
          const subId = String(session["subscription"] ?? "");
          if (refUser && subId) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            // subscription.created/updated may already have written the real
            // billing period; never shorten it or replace the plan name.
            const { data: existing } = await supabaseAdmin
              .from("developer_subscriptions")
              .select("plan, current_period_end")
              .eq("user_id", refUser)
              .eq("stripe_subscription_id", subId)
              .maybeSingle();
            const meta = (session["metadata"] ?? {}) as Record<string, string>;
            const provisional = Date.now() + 3 * 86_400_000;
            const existingEnd = existing?.current_period_end
              ? new Date(existing.current_period_end).getTime()
              : 0;
            await supabaseAdmin.from("developer_subscriptions").upsert({
              user_id: refUser,
              status: "active",
              plan: existing?.plan ?? meta["plan"] ?? "livekit_buy_button",
              stripe_subscription_id: subId,
              stripe_customer_id: String(session["customer"] ?? ""),
              current_period_end: new Date(Math.max(existingEnd, provisional)).toISOString(),
              updated_at: new Date().toISOString(),
            });
          }
          return new Response("ok", { status: 200 });
        }
        // Completion may precede settlement for delayed payment methods.
        // Keep every credit-purchase write behind the same paid-only gate.
        const { paidCreditCheckout } = await import("@/lib/credit-payment");
        if (!paidCreditCheckout(event.type, session)) {
          return new Response("Awaiting confirmed payment", { status: 200 });
        }
        const metadata = (session["metadata"] ?? {}) as Record<string, string>;
        const sessionId = String(session["id"] ?? "");
        let userId = metadata["user_id"];
        let credits = Number(metadata["credits"] ?? 0);

        // Buy-button credit purchase: no metadata, match the paid amount to a pack.
        let refUser = String(session["client_reference_id"] ?? "");
        // The payer's email is never used to pick an account: anyone can type any email at checkout.
        if (!userId && !refUser) console.warn("[stripe] paid session without account reference; not credited", sessionId);
        if (!userId && refUser && sessionId && session["payment_status"] === "paid") {
          const { getPricing } = await import("@/lib/pricing.server");
          const paid = Number(session["amount_subtotal"] ?? session["amount_total"] ?? 0);
          const pack = (await getPricing()).packs.find((p) => p.amountCents === paid);
          if (pack) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data: existing } = await supabaseAdmin
              .from("credit_purchases")
              .select("id")
              .eq("stripe_session_id", sessionId)
              .maybeSingle();
            if (existing) return new Response("already processed", { status: 200 });
            await supabaseAdmin.from("credit_purchases").insert({
              user_id: refUser,
              pack_id: pack.id,
              credits: pack.credits,
              amount_cents: pack.amountCents,
              status: "pending",
              stripe_session_id: sessionId,
            });
            userId = refUser;
            credits = pack.credits;
          }
        }

        if (!userId || !credits || !sessionId) {
          return new Response("missing metadata", { status: 200 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Idempotency: only the first completion for this session grants credits.
        const { data: updated } = await supabaseAdmin
          .from("credit_purchases")
          .update({ status: "completed", completed_at: new Date().toISOString() })
          .eq("stripe_session_id", sessionId)
          .neq("status", "completed")
          .select("id");

        if (!updated || updated.length === 0) {
          return new Response("already processed", { status: 200 });
        }

        await supabaseAdmin.rpc("grant_credits", { _user_id: userId, _amount: credits });

        return new Response("ok", { status: 200 });
      },
    },
  },
});
