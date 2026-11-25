import { z } from "zod";
import { domainPriceSchema } from "./domain-price";

export const domainBillingSchema = z.object({
  price_cents: domainPriceSchema,
  renewal_price_cents: domainPriceSchema.nullable().default(null),
}).refine(v => v.renewal_price_cents === null || v.renewal_price_cents >= v.price_cents, {
  message: "Annual renewal price must be at least the first-year price",
  path: ["renewal_price_cents"],
});

export type DomainBillingItem = { name: string; price_cents: number; renewal_price_cents: number | null };

export function domainIntroCoupon(discount: number): Record<string, string> {
  if (!Number.isSafeInteger(discount) || discount <= 0) throw new Error("Invalid introductory discount");
  return { duration: "once", currency: "usd", amount_off: String(discount), max_redemptions: "1", name: "First-year domain promotion" };
}

export function domainCheckoutPricing(items: DomainBillingItem[]) {
  if (!items.length) throw new Error("Choose a domain first");
  const recurring = items.some(i => i.renewal_price_cents !== null);
  if (recurring && items.length !== 1) throw new Error("Annual billing domains must be purchased separately");
  let discount = 0;
  const form: Record<string, string> = { mode: recurring ? "subscription" : "payment" };
  items.forEach((item, i) => {
    domainBillingSchema.parse(item);
    const amount = item.renewal_price_cents ?? item.price_cents;
    const prefix = `line_items[${i}]`;
    form[`${prefix}[price_data][currency]`] = "usd";
    form[`${prefix}[price_data][unit_amount]`] = String(amount);
    form[`${prefix}[price_data][product_data][name]`] = item.name;
    form[`${prefix}[quantity]`] = "1";
    if (item.renewal_price_cents !== null) {
      form[`${prefix}[price_data][recurring][interval]`] = "year";
      form[`${prefix}[price_data][recurring][interval_count]`] = "1";
      discount = amount - item.price_cents;
      form["custom_text[submit][message]"] = `$${(item.price_cents / 100).toFixed(2)} for the first year, then $${(amount / 100).toFixed(2)} every year until canceled. Contact the seller to cancel. Domain registration and registrar renewal are handled separately by the seller.`;
    }
  });
  return { form, discount, recurring };
}

export function stripeObjectId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") return value.id;
  return "";
}

export function domainEventSubscription(eventType: string, object: Record<string, unknown>) {
  if (eventType.startsWith("customer.subscription.")) return stripeObjectId(object["id"]);
  if (eventType === "invoice.paid" || eventType === "invoice.payment_failed") {
    const parent = object["parent"] as { subscription_details?: { subscription?: unknown } } | undefined;
    return stripeObjectId(object["subscription"] ?? parent?.subscription_details?.subscription);
  }
  return "";
}