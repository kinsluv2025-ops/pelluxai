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
describe('subscription checkout unlocks access only after settled payment', () => {
  const sub = (payment_status, mode = 'subscription') => ({ mode, payment_status });
  it('accepts a paid checkout and a trial with nothing due', async () => {
    const { settledSubscriptionCheckout } = await import('./credit-payment');
    expect(settledSubscriptionCheckout('checkout.session.completed', sub('paid'))).toBe(true);
    expect(settledSubscriptionCheckout('checkout.session.completed', sub('no_payment_required'))).toBe(true);
    expect(settledSubscriptionCheckout('checkout.session.async_payment_succeeded', sub('paid'))).toBe(true);
  });
  it('rejects a completed checkout whose payment has not settled', async () => {
    const { settledSubscriptionCheckout } = await import('./credit-payment');
    expect(settledSubscriptionCheckout('checkout.session.completed', sub('unpaid'))).toBe(false);
    expect(settledSubscriptionCheckout('checkout.session.completed', sub(undefined))).toBe(false);
    expect(settledSubscriptionCheckout('checkout.session.async_payment_succeeded', sub('unpaid'))).toBe(false);
    expect(settledSubscriptionCheckout('checkout.session.async_payment_failed', sub('paid'))).toBe(false);
    expect(settledSubscriptionCheckout('checkout.session.completed', sub('paid', 'payment'))).toBe(false);
  });
});
