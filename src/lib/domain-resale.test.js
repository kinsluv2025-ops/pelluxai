import { describe, expect, it } from "vitest";
import { parseNamecheapPricing, readResaleSettings, registrarOrder, resalePriceCents } from "./domain-resale";

describe("domain resale pricing", () => {
  it("adds the fixed markup to the registrar cost", () => {
    expect(resalePriceCents(10.98, { enabled: true, markupCents: 500, markupPercent: 0, maxPriceCents: 10000 })).toBe(1598);
  });
  it("applies the percent markup after the fixed markup, rounding up", () => {
    expect(resalePriceCents(10, { enabled: true, markupCents: 0, markupPercent: 10, maxPriceCents: 10000 })).toBe(1100);
    expect(resalePriceCents(9.99, { enabled: true, markupCents: 1, markupPercent: 15, maxPriceCents: 10000 })).toBe(1150);
  });
  it("reads the one-year price plus ICANN fee from Namecheap", () => {
    const xml = '<ApiResponse Status="OK"><Product Name="com"><Price Duration="2" DurationType="YEAR" YourPrice="30"/><Price Duration="1" DurationType="YEAR" Price="11.28" YourPrice="10.98" YourAdditonalCost="0.20" Currency="USD"/></Product></ApiResponse>';
    expect(parseNamecheapPricing(xml)).toBe(11.18);
  });
  it("returns no price when Namecheap reports an error", () => {
    expect(parseNamecheapPricing('<ApiResponse Status="ERROR"><Error>Bad</Error></ApiResponse>')).toBeNull();
  });
  it("keeps selling switched off when settings are missing or broken", () => {
    expect(readResaleSettings("not json").enabled).toBe(false);
    expect(readResaleSettings(undefined).enabled).toBe(false);
  });
  it("tries registrars in the order the owner chose", () => {
    expect(registrarOrder("porkbun")).toEqual(["porkbun"]);
    expect(registrarOrder("namecheap")).toEqual(["namecheap"]);
    expect(registrarOrder("porkbun_then_namecheap")).toEqual(["porkbun", "namecheap"]);
  });
  it("keeps older saved settings on Namecheap", () => {
    expect(readResaleSettings({ enabled: true, markupCents: 0, markupPercent: 0, maxPriceCents: 5000 }).provider).toBe("namecheap");
  });
});
