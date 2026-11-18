import { describe, it, expect } from "vitest";
import { emailAllowed, underDailyCap, EMAIL_PER_DAY } from "./project-email";

describe("project email rules", () => {
  it("lets members email only themselves", () => {
    expect(emailAllowed("me@x.com", "Me@X.com", false).ok).toBe(true);
    expect(emailAllowed("other@x.com", "me@x.com", false)).toEqual({ ok: false, error: "only_own_email" });
  });
  it("lets the app owner email only verified members", () => {
    expect(emailAllowed("anyone@y.org", "owner@x.com", true).ok).toBe(false);
    expect(emailAllowed("member@y.org", "owner@x.com", true, true).ok).toBe(true);
  });
  it("rejects bad addresses", () => {
    expect(emailAllowed("nope", "nope", true).ok).toBe(false);
  });
  it("caps 200 emails per day", () => {
    expect(EMAIL_PER_DAY).toBe(200);
    expect(underDailyCap(199)).toBe(true);
    expect(underDailyCap(200)).toBe(false);
  });
});
