import { describe, expect, it } from "vitest";
import { isSignupClosed, signupAllowedFor } from "./project-signup-closed";

describe("closed app sign-up", () => {
  it("blocks new VibeSave accounts", () => expect(isSignupClosed("4cbbd551-5c10-459f-816c-90bfaa1ef40a")).toBe(true));
  it("leaves other apps open", () => expect(isSignupClosed("b982a485-6ccf-4e89-bc4b-81022e272ed4")).toBe(false));
  const ghd = "251ad423-3c6b-4c0d-9bb1-20a19ad38453";
  it("lets only the owner's email create a Ghdtrade one account", () => {
    expect(signupAllowedFor(ghd, "Owner@Example.com", "owner@example.com")).toBe(true);
    expect(signupAllowedFor(ghd, "stranger@example.com", "owner@example.com")).toBe(false);
    expect(signupAllowedFor(ghd, undefined, "owner@example.com")).toBe(false);
    expect(signupAllowedFor(ghd, "owner@example.com", undefined)).toBe(false);
  });
  it("keeps other apps open and closed apps closed", () => {
    expect(signupAllowedFor("b982a485-6ccf-4e89-bc4b-81022e272ed4", "a@b.co", null)).toBe(true);
    expect(signupAllowedFor("4cbbd551-5c10-459f-816c-90bfaa1ef40a", "a@b.co", "a@b.co")).toBe(false);
  });
});
