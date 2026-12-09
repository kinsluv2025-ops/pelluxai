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
import { checkAppAdmin } from "./app-admin.server";
describe('YDM administrator verification', () => {
  const projectId = 'b982a485-6ccf-4e89-bc4b-81022e272ed4';
  function database(email, email_verified) {
    const query = { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { email, email_verified } }) };
    return { from: () => query };
  }
  it('permits the verified kinsluvapp@gmail.com YDM account', async () => {
    expect(await checkAppAdmin(database('kinsluvapp@gmail.com', true), projectId, 'account')).toBe(true);
  });
  it('does not grant an unverified kinsluvapp@gmail.com account Admin access', async () => {
    expect(await checkAppAdmin(database('kinsluvapp@gmail.com', false), projectId, 'account')).toBe(false);
  });
});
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
describe("VibeSave owner-only Admin", () => {
  const projectId = "4cbbd551-5c10-459f-816c-90bfaa1ef40a";
  function database(email, verified, ownerEmail = email) {
    return {
      from(table) {
        return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: table === "project_accounts" ? { email, email_verified: verified } : { user_id: "owner" } }) };
      },
      auth: { admin: { getUserById: async () => ({ data: { user: { email: ownerEmail } } }) } },
    };
  }
  it("allows only the verified kinsluv2025@gmail.com owner", async () => {
    expect(await checkAppAdmin(database("kinsluv2025@gmail.com", true), projectId, "account")).toBe(true);
  });
  it("denies kinsluvapp@gmail.com even if recorded as project owner", async () => {
    expect(await checkAppAdmin(database("kinsluvapp@gmail.com", true), projectId, "account")).toBe(false);
  });
  it("never bypasses owner email verification", async () => {
    expect(await checkAppAdmin(database("kinsluv2025@gmail.com", false), projectId, "account")).toBe(false);
  });
});
