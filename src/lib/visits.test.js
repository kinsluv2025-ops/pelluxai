import { describe, it, expect } from "vitest";
import { summarizeVisits, deviceFrom } from "./visits";
const row = (s, path, country, t = "2026-12-08T10:00:00Z") => ({ session_id: s, path, country, device: "mobile", referrer: null, created_at: t });
describe("summarizeVisits", () => {
  it("counts visits by session and countries per visit", () => {
    const r = summarizeVisits([row("a", "/", "IT"), row("a", "/chat", "IT"), row("b", "/", "US")]);
    expect(r.visits).toBe(2);
    expect(r.pageViews).toBe(3);
    expect(r.countries).toEqual([{ label: "IT", value: 1 }, { label: "US", value: 1 }]);
  });
  it("detects phones", () => { expect(deviceFrom("Mozilla iPhone")).toBe("mobile"); });
});
