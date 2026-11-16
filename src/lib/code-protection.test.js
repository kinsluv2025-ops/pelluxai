import { describe, it, expect } from "vitest";
import { protectPublishedHtml } from "./code-protection";
describe("protectPublishedHtml", () => {
  it("removes source map links so original code is not exposed", () => {
    const out = protectPublishedHtml("<head></head><script>a()\n//# sourceMappingURL=app.js.map</script>");
    expect(out).not.toContain("sourceMappingURL");
  });
  it("adds the view-source deterrent", () => {
    expect(protectPublishedHtml("<head></head>")).toContain("contextmenu");
  });
});
