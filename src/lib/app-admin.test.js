import { describe, it, expect } from "vitest";
import { cleanPaymentSettings } from "./app-admin.server";
describe("app admin payment settings", () => {
  it("rejects Stripe secret keys", () => {
    expect(cleanPaymentSettings({ stripePublishableKey: "sk_live_abc" }).rejected).toEqual(["stripePublishableKey"]);
  });
  it("rejects unknown secret fields", () => {
    expect(cleanPaymentSettings({ stripeSecretKey: "x" }).rejected).toEqual(["stripeSecretKey"]);
  });
  it("keeps public keys", () => {
    expect(cleanPaymentSettings({ stripePublishableKey: "pk_live_1" }).settings).toEqual({ stripePublishableKey: "pk_live_1" });
  });
});
