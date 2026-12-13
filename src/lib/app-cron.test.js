import { describe, it, expect } from "vitest";
import { nextRun, safeJobUrl } from "./app-cron.server";
describe("app scheduled jobs", () => {
  it("schedules the next run every N minutes", () => {
    expect(nextRun(new Date("2026-01-01T00:00:00Z"), 15).toISOString()).toBe("2026-01-01T00:15:00.000Z");
  });
  it("allows only public https URLs", () => {
    expect(safeJobUrl("http://example.com")).toBeNull();
    expect(safeJobUrl("https://127.0.0.1/x")).toBeNull();
    expect(safeJobUrl("https://example.com/hook")?.hostname).toBe("example.com");
    expect(safeJobUrl("https://user:pw@example.com/x")).toBeNull();
    expect(safeJobUrl("https://example.com:8443/x")).toBeNull();
    expect(safeJobUrl("https://metadata.internal/x")).toBeNull();
    expect(safeJobUrl("https://100.64.0.1/x")).toBeNull();
  });
});
