import { describe, expect, it } from "vitest";
import { inlineLocalAssets } from "./inline-assets";

const files = [
  { path: "index.html", content: "" },
  { path: "styles.css", content: "body{color:red}" },
  { path: "app.js", content: "window.loaded=1;" },
  { path: "js/util.js", content: "window.util=1;" },
];

describe("inlineLocalAssets", () => {
  it("inlines a project's own stylesheet", () => {
    const out = inlineLocalAssets('<link rel="stylesheet" href="styles.css">', files);
    expect(out).toContain("<style>");
    expect(out).toContain("body{color:red}");
    expect(out).not.toContain('href="styles.css"');
  });
  it("inlines a project's own script, including ./ and nested paths", () => {
    const out = inlineLocalAssets('<script src="./app.js"></script><script src="js/util.js"></script>', files);
    expect(out).toContain("window.loaded=1;");
    expect(out).toContain("window.util=1;");
    expect(out).not.toContain("src=");
  });
  it("leaves CDN scripts and missing files untouched", () => {
    const html = '<script src="https://cdn.tailwindcss.com"></script><script src="missing.js"></script>';
    expect(inlineLocalAssets(html, files)).toBe(html);
  });
  it("waits for the page when a script was deferred", () => {
    const out = inlineLocalAssets('<script defer src="app.js"></script>', files);
    expect(out).toContain('DOMContentLoaded');
  });
});
