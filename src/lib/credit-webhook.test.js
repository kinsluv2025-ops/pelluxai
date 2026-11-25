import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ completed: false, writes: [], grants: [] }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options) => options }));
vi.mock("@/lib/stripe.server", () => ({ stripeWebhookSecret: async () => "test", verifyStripeSignature: async () => true }));
vi.mock("@/lib/domain-billing", () => ({ domainEventSubscription: () => null }));
vi.mock("@/lib/pricing.server", () => ({ getPricing: async () => ({ packs: [{ id: "micro", credits: 500, amountCents: 299 }] }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => {
      let update = false;
      const query = {
        update: (data) => { update = true; state.writes.push(data); return query; },
        insert: async (data) => { state.writes.push(data); return { error: null }; },
        eq: () => query,
        neq: () => query,
        select: () => {
          if (!update) return query;
          const rows = state.completed ? [] : [{ id: "purchase" }];
          state.completed = true;
          return Promise.resolve({ data: rows });
        },
        maybeSingle: async () => ({ data: state.completed ? { id: "purchase" } : null }),
      };
      return query;
    },
    rpc: async (name, args) => { state.grants.push({ name, args }); return { error: null }; },
  },
}));

import { Route } from "../routes/api/public/stripe-webhook";

async function send(type, session) {
  return Route.server.handlers.POST({ request: new Request("https://pelluxai.com/api/public/stripe-webhook", {
    method: "POST", body: JSON.stringify({ type, data: { object: session } }),
  }) });
}

describe("signed Stripe credit webhook fulfillment", () => {
  beforeEach(() => { state.completed = false; state.writes = []; state.grants = []; });
  it("does not write or grant for pending metadata purchases", async () => {
    const response = await send("checkout.session.completed", { id: "cs_pending", mode: "payment", payment_status: "unpaid", metadata: { user_id: "buyer", credits: "500" } });
    expect(response.status).toBe(200);
    expect(state.writes).toEqual([]);
    expect(state.grants).toEqual([]);
  });
  it("does not write or grant for pending buy-button purchases", async () => {
    await send("checkout.session.completed", { id: "cs_button", mode: "payment", payment_status: "unpaid", client_reference_id: "buyer", amount_total: 299 });
    expect(state.writes).toEqual([]);
    expect(state.grants).toEqual([]);
  });
  it("grants a delayed metadata purchase once after settlement, not on replay", async () => {
    const session = { id: "cs_delayed", mode: "payment", payment_status: "paid", metadata: { user_id: "buyer", credits: "500" } };
    await send("checkout.session.async_payment_succeeded", session);
    await send("checkout.session.completed", session);
    expect(state.grants).toEqual([{ name: "grant_credits", args: { _user_id: "buyer", _amount: 500 } }]);
  });
  it("still fulfills a settled buy-button purchase", async () => {
    await send("checkout.session.async_payment_succeeded", { id: "cs_button_paid", mode: "payment", payment_status: "paid", client_reference_id: "buyer", amount_total: 299 });
    expect(state.writes[0]).toMatchObject({ user_id: "buyer", credits: 500, amount_cents: 299 });
    expect(state.grants).toEqual([{ name: "grant_credits", args: { _user_id: "buyer", _amount: 500 } }]);
  });
});