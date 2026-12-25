import { describe, expect, it } from "vitest";
import { emailOwnershipProven, pendingInviteeIds } from "./email-proof";

describe("email ownership proof", () => {
  it("rejects an auto-confirmed address nobody clicked a link for", () => {
    expect(emailOwnershipProven({ email: "a@x.com", email_confirmed_at: "2026-01-01", identities: [{ provider: "email", identity_data: { email: "a@x.com", email_verified: true } }] }, "a@x.com")).toBe(false);
  });
  it("accepts a followed confirmation or invitation link", () => {
    expect(emailOwnershipProven({ email: "a@x.com", email_confirmed_at: "2026-01-01", confirmation_sent_at: "2026-01-01" }, "A@x.com")).toBe(true);
    expect(emailOwnershipProven({ email: "a@x.com", email_confirmed_at: "2026-01-01", invited_at: "2026-01-01" }, "a@x.com")).toBe(true);
  });
  it("accepts a provider-verified identity only for the same address", () => {
    const user = { email: "a@x.com", identities: [{ provider: "google", identity_data: { email: "a@x.com", email_verified: true } }] };
    expect(emailOwnershipProven(user, "a@x.com")).toBe(true);
    expect(emailOwnershipProven({ ...user, identities: [{ provider: "google", identity_data: { email: "b@x.com", email_verified: true } }] }, "a@x.com")).toBe(false);
    expect(emailOwnershipProven(user, "other@x.com")).toBe(false);
    expect(emailOwnershipProven(null, "a@x.com")).toBe(false);
  });
});

describe("invitations from someone who lost staff authority", () => {
  it("cancels only invitees who never signed in", () => {
    const granted = [{ user_id: "pending" }, { user_id: "pending" }, { user_id: "active" }];
    expect(pendingInviteeIds(granted, (id) => id === "active")).toEqual(["pending"]);
  });
});
