import { describe, expect, it } from "vitest";
import { paidCreditCheckout } from "./credit-payment";

describe("credit checkout settlement", () => {
  it("rejects pending completed checkouts even with credit metadata", () => {
    expect(paidCreditCheckout("checkout.session.completed", { mode: "payment", payment_status: "unpaid", metadata: { user_id: "buyer", credits: "500" } })).toBe(false);
  });
  it("rejects missing payment confirmation", () => {
    expect(paidCreditCheckout("checkout.session.completed", { mode: "payment" })).toBe(false);
  });
  it("accepts settled immediate payments", () => {
    expect(paidCreditCheckout("checkout.session.completed", { mode: "payment", payment_status: "paid" })).toBe(true);
  });
  it("accepts delayed payments only after settlement", () => {
    expect(paidCreditCheckout("checkout.session.async_payment_succeeded", { mode: "payment", payment_status: "paid" })).toBe(true);
    expect(paidCreditCheckout("checkout.session.async_payment_succeeded", { mode: "payment", payment_status: "unpaid" })).toBe(false);
  });
  it("does not grant credits for failed or free payments", () => {
    expect(paidCreditCheckout("checkout.session.async_payment_failed", { mode: "payment", payment_status: "paid" })).toBe(false);
    expect(paidCreditCheckout("checkout.session.completed", { mode: "payment", payment_status: "no_payment_required" })).toBe(false);
  });
  it("keeps subscriptions out of credit fulfillment", () => {
    expect(paidCreditCheckout("checkout.session.completed", { mode: "subscription", payment_status: "paid" })).toBe(false);
  });
});