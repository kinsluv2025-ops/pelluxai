import { describe, expect, it } from "vitest";
import { companionHost, canonicalRedirect } from "./domain-canonical";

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

describe("canonical redirect", () => {
  it("sends a www visit to the saved root address", () => {
    expect(canonicalRedirect({ pathname: "/", search: "" }, "www.vibesave.xyz", "vibesave.xyz"))
      .toBe("https://vibesave.xyz/");
  });
  it("keeps the path and query while redirecting", () => {
    expect(canonicalRedirect({ pathname: "/download", search: "?id=7" }, "www.vibesave.xyz", "vibesave.xyz"))
      .toBe("https://vibesave.xyz/download?id=7");
  });
  it("sends a bare visit to the saved www address when www is canonical", () => {
    expect(canonicalRedirect({ pathname: "/x", search: "" }, "vibesave.xyz", "www.vibesave.xyz"))
      .toBe("https://www.vibesave.xyz/x");
  });
  it("never redirects the canonical address itself", () => {
    expect(canonicalRedirect({ pathname: "/", search: "" }, "vibesave.xyz", "vibesave.xyz")).toBeNull();
    expect(canonicalRedirect({ pathname: "/", search: "" }, "www.vibesave.xyz", "www.vibesave.xyz")).toBeNull();
  });
  it("never pulls an unrelated name onto the project's domain", () => {
    expect(canonicalRedirect({ pathname: "/", search: "" }, "evil.example", "vibesave.xyz")).toBeNull();
    expect(canonicalRedirect({ pathname: "/", search: "" }, "app.vibesave.xyz", "vibesave.xyz")).toBeNull();
    expect(canonicalRedirect({ pathname: "/", search: "" }, "vibesave.xyz", "")).toBeNull();
  });
});
