import { describe, it, expect } from "vitest";
import { shouldEscalate, escalatedFixPrompt, isFreeFixRequest } from "./free-fix";
describe("escalated fixes", () => {
  it("offers Lovable AI only after 3 tries", () => {
    expect(shouldEscalate(2)).toBe(false);
    expect(shouldEscalate(3)).toBe(true);
  });
  it("escalated requests never use the free allowance", () => {
    expect(isFreeFixRequest(escalatedFixPrompt("XSS in index.html", 3))).toBe(false);
  });
});
