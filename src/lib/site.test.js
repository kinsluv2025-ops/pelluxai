import { describe, expect, it } from "vitest";
import { PUBLISH_DOMAIN, PUBLISH_DOMAIN_LIVE, publishSubdomain, publishedAppUrl } from "./site";

describe("published app addresses", () => {
  it("publishes apps under pelluxai.app", () => {
    expect(PUBLISH_DOMAIN).toBe("pelluxai.app");
    expect(publishedAppUrl("myapp")).toBe(PUBLISH_DOMAIN_LIVE ? "https://myapp.pelluxai.app" : "https://pelluxai.com/p/myapp");
  });
  it("reads the link name only from a single-level pelluxai.app address", () => {
    expect(publishSubdomain("MyApp.pelluxai.app")).toBe("myapp");
    for (const host of ["pelluxai.app", "www.pelluxai.app", "a.b.pelluxai.app", "myapp.pelluxai.com", "myapp.pelluxai.app.evil.com"]) expect(publishSubdomain(host)).toBeNull();
  });
});
