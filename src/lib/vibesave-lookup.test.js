import { describe, it, expect } from "vitest";
import { platformOf, outcomeOf } from "./vibesave-lookup.server";
describe("vibesave download analytics", () => {
  it("names each platform", () => {
    expect(platformOf("https://x.com/a/status/1")).toBe("x");
    expect(platformOf("https://www.tiktok.com/@a/video/1")).toBe("tiktok");
    expect(platformOf("https://youtu.be/abc")).toBe("youtube");
    expect(platformOf("https://www.instagram.com/reel/1")).toBe("instagram");
    expect(platformOf("https://fb.watch/x")).toBe("facebook");
    expect(platformOf("hello")).toBe("unknown");
  });
  it("classifies outcomes", () => {
    expect(outcomeOf(200)).toBe("success");
    expect(outcomeOf(400)).toBe("invalid");
    expect(outcomeOf(503)).toBe("failed");
  });
});
