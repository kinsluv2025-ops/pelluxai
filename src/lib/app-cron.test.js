import { describe, it, expect } from "vitest";
import { nextRun, ownJobUrl, safeJobUrl } from "./app-cron.server";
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
  it("lets an HTTP job call only its own project's functions on Pellux", () => {
    const id = "251ad423-3c6b-4c0d-9bb1-20a19ad38453";
    const other = "11111111-2222-3333-4444-555555555555";
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/bot-tick`, id)?.hostname).toBe("pelluxai.com");
    expect(ownJobUrl("https://example.com/hook", id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${other}/bot-tick`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/../../bot-cron`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com.evil.example/api/public/project-fn/${id}/x`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/x`, "not-an-id")).toBeNull();
  });
});
