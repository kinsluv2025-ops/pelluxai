import { describe, expect, it } from "vitest";
import { inlineLocalAssets } from "./inline-assets";
import vm from "node:vm";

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
    const out = inlineLocalAssets('<head><script defer src="app.js"></script></head><body><main>Page</main></body>', files);
    expect(out.indexOf('window.loaded=1')).toBeGreaterThan(out.indexOf('</main>'));
    expect(out.indexOf('window.loaded=1')).toBeLessThan(out.indexOf('</body>'));
  });
  it("keeps deferred handlers globally callable, shared state ordered and startup listeners active", () => {
    const source = [
      { path: "state.js", content: 'let shared=7; function signIn(){return shared;} document.addEventListener("DOMContentLoaded",()=>{window.initialized=shared;});' },
      { path: "app.js", content: 'shared+=2; window.answer=signIn();' },
    ];
    const out = inlineLocalAssets('<head><script defer src="state.js"></script><script defer src="app.js"></script></head><body><main></main></body>', source);
    const listeners = [];
    const context = vm.createContext({ window: {}, document: { addEventListener: (event, fn) => { if (event === "DOMContentLoaded") listeners.push(fn); } } });
    for (const match of out.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) vm.runInContext(match[1], context);
    expect(vm.runInContext('signIn()', context)).toBe(9);
    expect(context.window.answer).toBe(9);
    listeners.forEach(fn => fn());
    expect(context.window.initialized).toBe(9);
  });
});
