import { describe, expect, it } from "vitest";
import { crossedLowCredit, shouldEmail } from "./notify-prefs.js";

describe("notification emails", () => {
  it("emails publish alerts when Publishing is on", () => {
    expect(shouldEmail("publish", { email_publish: true })).toBe(true);
  });
  it("does not email when the switch is off", () => {
    expect(shouldEmail("build", { email_builds: false })).toBe(false);
  });
  it("product news is off by default", () => {
    expect(shouldEmail("product", null)).toBe(false);
  });
  it("credit alert fires only when crossing below 5", () => {
    expect(crossedLowCredit(6, 4)).toBe(true);
    expect(crossedLowCredit(4, 3)).toBe(false);
  });
});
