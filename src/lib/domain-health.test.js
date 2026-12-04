import { describe, expect, it } from "vitest";
import { gradeDns, gradeRouting } from "./domain-health";

describe("domain health", () => {
  it("DNS passes only when pointing at hosting IP", () => {
    expect(gradeDns(["185.158.133.1"], []).level).toBe("ok");
    expect(gradeDns(["207.207.210.36"], []).level).toBe("fail");
    expect(gradeDns([], []).level).toBe("fail");
  });
  it("routing fails on edge refusal or redirect away", () => {
    expect(gradeRouting(421, "https://nameydm.com/", "nameydm.com", false).level).toBe("fail");
    expect(gradeRouting(200, "https://porkbun.com/", "nameydm.com", false).level).toBe("fail");
    expect(gradeRouting(200, "https://www.pelluxai.com/", "pelluxai.com", true).level).toBe("ok");
  });
});
