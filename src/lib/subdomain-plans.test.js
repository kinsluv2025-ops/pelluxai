import { describe, expect, it } from "vitest";
import { DEFAULT_SUBDOMAIN_SETTINGS, checkSubdomainLabel, planIsActive, remainingSlots } from "./subdomain-plans";

describe("subdomain plans", () => {
  it("defaults to 2 for $1, 5 for $5 and unlimited for $10 a year", () => {
    expect(DEFAULT_SUBDOMAIN_SETTINGS.plans.map((p) => [p.limit, p.priceCents])).toEqual([[2, 100], [5, 500], [null, 1000]]);
  });
  it("stops adding once the plan limit is reached", () => {
    expect(remainingSlots(2, 2)).toBe(0);
    expect(remainingSlots(5, 3)).toBe(2);
    expect(remainingSlots(null, 40)).toBeGreaterThan(0);
  });
  it("counts a plan only while paid and not expired", () => {
    const future = new Date(Date.now() + 86400000).toISOString();
    expect(planIsActive({ status: "active", periodEnd: future })).toBe(true);
    expect(planIsActive({ status: "canceled", periodEnd: future })).toBe(false);
    expect(planIsActive({ status: "active", periodEnd: new Date(Date.now() - 1000).toISOString() })).toBe(false);
  });
  it("rejects reserved and badly formed names", () => {
    expect(checkSubdomainLabel("My-Shop")).toEqual({ ok: true, label: "my-shop" });
    expect(checkSubdomainLabel("www").ok).toBe(false);
    expect(checkSubdomainLabel("a").ok).toBe(false);
    expect(checkSubdomainLabel("-bad").ok).toBe(false);
  });
});
