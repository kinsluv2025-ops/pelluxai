import { describe, expect, it } from "vitest";
import { cleanDomain, parseGodaddyCheck, parseNamecheapCheck, parsePorkbunCheck, transferEligibility } from "./registrar-checks";

describe("registrar checks", () => {
  it("normalises domains and rejects junk", () => {
    expect(cleanDomain("https://www.VibeSave.com/path")).toBe("vibesave.com");
    expect(cleanDomain("not a domain")).toBeNull();
  });
  it("reads availability from each registrar", () => {
    expect(parseNamecheapCheck('<ApiResponse Status="OK"><DomainCheckResult Domain="a.com" Available="true" IsPremiumName="false"/></ApiResponse>', "a.com").available).toBe(true);
    expect(() => parseNamecheapCheck('<ApiResponse Status="ERROR"><Error Number="1">Bad key</Error></ApiResponse>', "a.com")).toThrow("Bad key");
    expect(parseGodaddyCheck({ available: false, price: 11990000, currency: "USD" }, "a.com")).toMatchObject({ available: false, price: 11.99 });
    expect(parsePorkbunCheck({ status: "SUCCESS", response: { avail: "yes", price: "9.73" } }, "a.com")).toMatchObject({ available: true, price: 9.73 });
  });
  it("blocks transfers that are locked, new or unregistered", () => {
    const now = Date.parse("2026-11-27");
    expect(transferEligibility(null, "x.com").eligible).toBe(false);
    expect(transferEligibility({ status: ["client transfer prohibited"], events: [] }, "x.com", now).eligible).toBe(false);
    expect(transferEligibility({ status: ["active"], events: [{ eventAction: "registration", eventDate: "2026-11-01" }] }, "x.com", now).eligible).toBe(false);
    expect(transferEligibility({ status: ["active"], events: [{ eventAction: "registration", eventDate: "2020-01-01" }] }, "x.com", now).eligible).toBe(true);
  });
});
