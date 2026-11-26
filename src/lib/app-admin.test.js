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
import { checkNewPassword } from "./app-admin.server";
describe("owner set password", () => {
  it("rejects passwords under 8 characters", () => {
    expect(checkNewPassword("a@b.com", "short7!")).toBe("Password must be at least 8 characters.");
  });
  it("accepts an 8-character password", () => {
    expect(checkNewPassword("a@b.com", "12345678")).toBeNull();
  });
});
import { checkResendKey } from "./app-admin.server";
describe("app Resend key and monthly plan", () => {
  it("rejects keys not starting with re_", () => {
    expect(checkResendKey("sk_live_1234567890abc")).not.toBeNull();
  });
  it("accepts a Resend key", () => {
    expect(checkResendKey("re_1234567890abcdef")).toBeNull();
  });
  it("accepts only Stripe payment links for the monthly plan", () => {
    expect(cleanPaymentSettings({ stripeMonthlyLink: "https://evil.example/pay" }).rejected).toEqual(["stripeMonthlyLink"]);
    expect(cleanPaymentSettings({ stripeMonthlyLink: "https://buy.stripe.com/abc" }).settings).toEqual({ stripeMonthlyLink: "https://buy.stripe.com/abc" });
  });
});
