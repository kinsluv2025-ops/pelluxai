import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { stripeRequest } from "./stripe.server";

/** Always read Stripe's current subscription: delayed events must not resurrect cancellations. */
export async function syncDomainSubscription(db: SupabaseClient<Database>, subscriptionId: string) {
  const { data: order, error } = await db.from("domain_orders").select("id,stripe_subscription_id").eq("stripe_subscription_id", subscriptionId).maybeSingle();
  if (error) throw new Error("Could not load domain subscription");
  if (!order) return false;
  const subscription = await stripeRequest<Record<string, unknown>>(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {}, { method: "GET" });
  const metadata = subscription["metadata"] as Record<string, string> | undefined;
  if (metadata?.["domain_order_id"] !== order.id || subscription["id"] !== order.stripe_subscription_id) throw new Error("Domain subscription mismatch");
  const items = subscription["items"] as { data?: Array<{ current_period_end?: number }> } | undefined;
  const end = Number(subscription["current_period_end"] ?? items?.data?.[0]?.current_period_end ?? 0);
  const { error: saved } = await db.from("domain_orders").update({
    subscription_status: String(subscription["status"] ?? "pending"),
    cancel_at_period_end: subscription["cancel_at_period_end"] === true,
    current_period_end: end ? new Date(end * 1000).toISOString() : null,
  }).eq("id", order.id).eq("stripe_subscription_id", subscriptionId);
  if (saved) throw new Error("Could not save domain subscription");
  return true;
}