import { describe, expect, it } from "vitest";
import { PUBLISH_DOMAIN, PUBLISH_DOMAIN_LIVE, hasOwnAddress, projectPageUrl, publishSubdomain, publishedAppUrl, safeReturnBase } from "./site";

describe("published app addresses", () => {
  it("publishes apps under pelluxai.app", () => {
    expect(PUBLISH_DOMAIN).toBe("pelluxai.app");
    expect(PUBLISH_DOMAIN_LIVE).toBe(true);
    expect(publishedAppUrl("myapp")).toBe("https://myapp.pelluxai.app");
    expect(publishedAppUrl("giftedone")).toBe("https://giftedone.pelluxai.app");
  });
  it("keeps the /p/ link for names that cannot be their own address", () => {
    for (const name of ["www", "api", "app", "admin", "mail", "docs", "shop-"]) {
      expect(hasOwnAddress(name)).toBe(false);
      expect(publishedAppUrl(name)).toBe(`https://pelluxai.app/p/${name}`);
    }
    expect(hasOwnAddress("ghdtrade-2")).toBe(true);
  });
  it("keeps project pages on pelluxai.app, never pelluxai.com", () => {
    expect(projectPageUrl("giftedone")).toBe("https://pelluxai.app/p/giftedone");
    expect(publishedAppUrl("giftedone")).not.toContain("pelluxai.com");
  });
  it("returns payments to the primary address when they started there", () => {
    expect(safeReturnBase("https://pelluxai.app/build")).toBe("https://pelluxai.app");
    expect(safeReturnBase("https://evil.pelluxai.app.example/x")).toBe("https://pelluxai.com");
  });
  it("reads the link name only from a single-level pelluxai.app address", () => {
    expect(publishSubdomain("MyApp.pelluxai.app")).toBe("myapp");
    for (const host of ["pelluxai.app", "www.pelluxai.app", "a.b.pelluxai.app", "myapp.pelluxai.com", "myapp.pelluxai.app.evil.com"]) expect(publishSubdomain(host)).toBeNull();
  });
});
