import { describe, expect, it } from "vitest";
import { domainCheckoutPricing, domainBillingSchema, domainEventSubscription, domainIntroCoupon } from "./domain-billing";

const domain = { name: "viebesave.com", price_cents: 99, renewal_price_cents: 1900 };
describe("annual domain billing", () => {
  it("charges 99 cents in the first annual invoice with an $18.01 one-invoice discount", () => {
    const result = domainCheckoutPricing([domain]);
    expect(Number(result.form["line_items[0][price_data][unit_amount]"]) - result.discount).toBe(99);
    expect(result.discount).toBe(1801);
  });
  it("sets subsequent annual invoices to $19 with a yearly billing interval", () => {
    const { form } = domainCheckoutPricing([domain]);
    expect(form["mode"]).toBe("subscription");
    expect(form["line_items[0][price_data][unit_amount]"]).toBe("1900");
    expect(form["line_items[0][price_data][recurring][interval]"]).toBe("year");
    expect(form["line_items[0][price_data][recurring][interval_count]"]).toBe("1");
  });
  it("applies the $18.01 discount only once, never to later years or another buyer", () => {
    expect(domainIntroCoupon(1801)).toMatchObject({ duration: "once", amount_off: "1801", max_redemptions: "1", currency: "usd" });
  });
  it("leaves existing one-time listings unchanged", () => {
    const { form, discount } = domainCheckoutPricing([{ ...domain, renewal_price_cents: null }]);
    expect(form["mode"]).toBe("payment");
    expect(form["line_items[0][price_data][unit_amount]"]).toBe("99");
    expect(discount).toBe(0);
  });
  it("rejects recurring multi-domain carts", () => {
    expect(() => domainCheckoutPricing([domain, { ...domain, name: "other.com" }])).toThrow();
  });
  it("rejects renewal prices below the introductory price", () => {
    expect(domainBillingSchema.safeParse({ price_cents: 1900, renewal_price_cents: 99 }).success).toBe(false);
  });
  it("finds renewal subscriptions in both invoice API formats", () => {
    expect(domainEventSubscription("invoice.paid", { subscription: "sub_domain" })).toBe("sub_domain");
    expect(domainEventSubscription("invoice.payment_failed", { parent: { subscription_details: { subscription: "sub_domain" } } })).toBe("sub_domain");
  });
});