import { describe, it, expect } from "vitest";
import { securityScan } from "./project-health";
const scan = (content) => securityScan([{ path: "a.js", content }], true).filter((i) => i.label === "Raw HTML injection").length;
describe("raw HTML check", () => {
  it("ignores fixed and sanitized markup", () => {
    expect(scan("a.innerHTML = '';\nb.innerHTML = '<p>Hi</p>';\nc.innerHTML = sanitizeHTML(x);\nd.innerHTML = `<h3>A</h3>\n<p>B</p>`;")).toBe(0);
  });
  it("flags markup built from variables", () => {
    expect(scan("a.innerHTML = `<b>${name}</b>`;\nb.innerHTML = userText;\nc.innerHTML = '<i>' + t;")).toBe(3);
  });
});
