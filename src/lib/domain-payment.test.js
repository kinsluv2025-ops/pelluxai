import { describe, expect, it } from "vitest";
import { paidDomainSession } from "./domain-payment";

describe("domain payment completion", () => {
  it("does not sell domains before Stripe confirms payment", () => {
    expect(paidDomainSession({ metadata: { domain_order_id: "order" }, payment_status: "unpaid" })).toBeNull();
  });
  it("passes the verified Stripe amount and currency to atomic completion", () => {
    expect(paidDomainSession({ metadata: { domain_order_id: "order" }, payment_status: "paid", id: "cs_test", amount_total: 249900, currency: "usd" })).toEqual({ p_order: "order", p_session: "cs_test", p_amount: 249900, p_currency: "usd" });
  });
  it("leaves ordinary credit checkouts out of domain fulfillment", () => {
    expect(paidDomainSession({ metadata: { credits: "100" }, payment_status: "paid" })).toBeNull();
  });
});