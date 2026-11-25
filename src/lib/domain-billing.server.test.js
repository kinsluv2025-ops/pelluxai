import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./stripe.server", () => ({ stripeRequest: vi.fn() }));
import { stripeRequest } from "./stripe.server";
import { syncDomainSubscription } from "./domain-billing.server";

function database(order = { id: "order-1", stripe_subscription_id: "sub_1" }, saveError = null) {
  const saved = vi.fn();
  const read = { select: () => read, eq: () => read, maybeSingle: async () => ({ data: order, error: null }) };
  const write = { eq: () => write, then: resolve => resolve({ error: saveError }) };
  return { db: { from: () => ({ ...read, update: value => { saved(value); return write; } }) }, saved };
}
describe("domain subscription event handling", () => {
  beforeEach(() => vi.clearAllMocks());
  it("reads current canceled state instead of trusting a delayed active event", async () => {
    stripeRequest.mockResolvedValue({ id: "sub_1", metadata: { domain_order_id: "order-1" }, status: "canceled", cancel_at_period_end: true, current_period_end: 1800000000 });
    const { db, saved } = database();
    expect(await syncDomainSubscription(db, "sub_1")).toBe(true);
    expect(stripeRequest).toHaveBeenCalledWith("/subscriptions/sub_1", {}, { method: "GET" });
    expect(saved).toHaveBeenCalledWith({ subscription_status: "canceled", cancel_at_period_end: true, current_period_end: new Date(1800000000 * 1000).toISOString() });
  });
  it("cannot attach another order's subscription", async () => {
    stripeRequest.mockResolvedValue({ id: "sub_1", metadata: { domain_order_id: "other-order" } });
    const { db, saved } = database();
    await expect(syncDomainSubscription(db, "sub_1")).rejects.toThrow("mismatch");
    expect(saved).not.toHaveBeenCalled();
  });
  it("does not alter ordinary developer subscriptions", async () => {
    const { db } = database(null);
    expect(await syncDomainSubscription(db, "sub_developer")).toBe(false);
    expect(stripeRequest).not.toHaveBeenCalled();
  });
  it("requests event retry when the billing status cannot be saved", async () => {
    stripeRequest.mockResolvedValue({ id: "sub_1", metadata: { domain_order_id: "order-1" }, status: "past_due" });
    const { db } = database(undefined, { message: "unavailable" });
    await expect(syncDomainSubscription(db, "sub_1")).rejects.toThrow("Could not save");
  });
});