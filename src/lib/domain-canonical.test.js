import { describe, expect, it } from "vitest";
import { companionHost } from "./domain-canonical";

describe("canonical custom-domain address", () => {
  it("pairs a root domain with its www name in both directions", () => {
    expect(companionHost("vibesave.xyz")).toBe("www.vibesave.xyz");
    expect(companionHost("www.vibesave.xyz")).toBe("vibesave.xyz");
  });
  it("ignores letter case and a trailing dot", () => {
    expect(companionHost("WWW.VibeSave.XYZ")).toBe("vibesave.xyz");
    expect(companionHost("vibesave.xyz.")).toBe("www.vibesave.xyz");
  });
  it("gives a deeper subdomain no companion", () => {
    expect(companionHost("app.site.com")).toBeNull();
    expect(companionHost("www")).toBeNull();
    expect(companionHost("")).toBeNull();
  });
});
