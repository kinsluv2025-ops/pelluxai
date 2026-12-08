import { describe, it, expect } from "vitest";
import { isOwnerEmail } from "./admin-owner";
describe("isOwnerEmail", () => {
  it("allows only the owner", () => {
    expect(isOwnerEmail("Kinsluv2025@gmail.com ")).toBe(true);
    expect(isOwnerEmail("kinsluvapp@gmail.com")).toBe(false);
    expect(isOwnerEmail(null)).toBe(false);
  });
});
