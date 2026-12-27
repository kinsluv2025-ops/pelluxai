import { afterEach, describe, expect, it, vi } from "vitest";
import { publicDomainListings } from "../lib/domain-listings.server";
import { adOnlineChecksAllowed, checkAdConfigurationOnlineDetailed } from "../lib/vibesave-ad-urls.server";

function fakeDb(project, rows) {
  const asked = [];
  return {
    asked,
    from(table) {
      asked.push(table);
      const result = table === "projects" ? { data: project, error: null } : { data: rows, error: null };
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => result, order: async () => result };
      return chain;
    },
  };
}

describe("public domain listings", () => {
  const rows = [{ id: "1", name: "draft.com", price_cents: 5000 }];
  it("returns nothing for a project that is not published, without reading its listings", async () => {
    const db = fakeDb({ is_published: false }, rows);
    expect(await publicDomainListings(db, "p")).toEqual({ listings: [], published: false });
    expect(db.asked).toEqual(["projects"]);
  });
  it("returns nothing for an unknown project", async () => {
    expect((await publicDomainListings(fakeDb(null, rows), "p")).listings).toEqual([]);
  });
  it("returns the listings of a published project", async () => {
    expect(await publicDomainListings(fakeDb({ is_published: true }, rows), "p")).toEqual({ listings: rows, published: true });
  });
});

describe("ad script checks", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("allows online checks only for VibeSave", () => {
    expect(adOnlineChecksAllowed("4cbbd551-5c10-459f-816c-90bfaa1ef40a")).toBe(true);
    expect(adOnlineChecksAllowed("251ad423-3c6b-4c0d-9bb1-20a19ad38453")).toBe(false);
  });
  it("contacts no outside address when online checks are off", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const network = { id: "n1", name: "Probe", publisherId: "", verificationTag: "", snippet: '<script src="https://example.org/a.js"></script>', placements: ["home"], display: "background" };
    const result = await checkAdConfigurationOnlineDetailed({ networks: [network], verification: "", adsTxt: "", online: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.checks.some((check) => String(check.code).startsWith("ad-url-"))).toBe(false);
  });
});
