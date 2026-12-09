import { describe, expect, it } from "vitest";
import { publishedVisitSummary, recordPublishedVisit } from "./published-visits.server";

describe("private published-app visits", () => {
  it("reads only VibeSave's published path and groups real visits by country", async () => {
    const filters = [];
    const rows = [
      { session_id: "one", path: "/p/vibesave", country: "IT", device: "mobile", referrer: null, created_at: "2026-12-08T10:00:00Z" },
      { session_id: "one", path: "/p/vibesave", country: "IT", device: "mobile", referrer: null, created_at: "2026-12-08T11:00:00Z" },
      { session_id: "two", path: "/p/vibesave", country: "US", device: "desktop", referrer: null, created_at: "2026-12-08T11:00:00Z" },
    ];
    const db = { from: (table) => ({ select() { return this; }, eq(col, value) { filters.push([table, col, value]); return this; }, gte() { return this; }, order() { return this; }, maybeSingle: async () => ({ data: { published_slug: "vibesave" } }), range: async () => ({ data: rows }) }) };
    const r = await publishedVisitSummary(db, "4cbbd551-5c10-459f-816c-90bfaa1ef40a", 30);
    expect(filters).toContainEqual(["site_visits", "path", "/p/vibesave"]);
    expect(r.visits).toBe(2);
    expect(r.pageViews).toBe(3);
    expect(r.countries).toEqual([{ label: "IT", value: 1 }, { label: "US", value: 1 }]);
  });
  it("does not disguise unavailable counts as zero", async () => {
    const db = { from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ error: { message: "offline" } }) }) };
    await expect(publishedVisitSummary(db, "project", 30)).rejects.toThrow("temporarily unavailable");
  });
  it("never stores a visitor's raw IP address", async () => {
    let saved;
    const db = { from: () => ({ insert: async (row) => { saved = row; } }) };
    await recordPublishedVisit(db, new Request("https://pelluxai.com/p/vibesave", { headers: { "user-agent": "Mozilla iPhone", "cf-connecting-ip": "198.51.100.7", "cf-ipcountry": "IT" } }), "/p/vibesave");
    expect(saved.country).toBe("IT");
    expect(saved.device).toBe("mobile");
    expect(saved.session_id).toMatch(/^[a-f0-9]{24}$/);
    expect(JSON.stringify(saved)).not.toContain("198.51.100.7");
  });
});