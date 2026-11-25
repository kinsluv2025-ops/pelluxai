import { describe, expect, it } from "vitest";
import { TRANSFER_OFFER, transferOfferAmounts, transferRequestSchema, transferRequestStatusSchema } from "./domain-transfer-request";

describe("external domain transfer requests", () => {
  it("accepts a domain and any external registrar rather than only the platform receiving providers", () => {
    expect(transferRequestSchema.parse({ domain: " Example.COM ", currentRegistrar: "Cloudflare" })).toEqual({ domain: "example.com", currentRegistrar: "Cloudflare" });
    expect(transferRequestSchema.safeParse({ domain: "example.com", currentRegistrar: "Another registrar" }).success).toBe(true);
  });
  it("sets exactly 20% on both the transfer fee and first-year registration", () => {
    expect(TRANSFER_OFFER).toEqual({ offer_percent: 20, offer_scope: "transfer_and_first_year" });
    expect(transferOfferAmounts(1000, 2000)).toEqual({ transferDiscount: 200, firstYearDiscount: 400, totalCents: 2400 });
  });
  it("does not apply the external-transfer offer to GetDomain itself", () => {
    expect(transferRequestSchema.safeParse({ domain: "example.com", currentRegistrar: "GetDomain.com" }).success).toBe(false);
  });
  it("does not treat a request review as completed domain ownership transfer", () => {
    expect(transferRequestStatusSchema.safeParse("Completed").success).toBe(false);
    expect(transferRequestStatusSchema.parse("Closed")).toBe("Closed");
  });
});