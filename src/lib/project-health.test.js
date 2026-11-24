import { describe, expect, test } from "bun:test";
import { securityScan, seoChecks, seoFixes, databaseInfo } from "./project-health.ts";
import { buildVibeSaveCloudClient, VIBESAVE_CLOUD_PATH } from "./vibesave-cloud.ts";

const base = [{ path: "index.html", content: "<html><head></head><body></body></html>" }];

describe("project health", () => {
  test("recognizes the connected Cloud adapter and its private saved-data tables", () => {
    const info = databaseInfo([{path: VIBESAVE_CLOUD_PATH, content: buildVibeSaveCloudClient()}]);
    expect(info.usesPelluxAuth).toBe(true);
    expect(info.tables).toEqual(["vibesave_profiles", "vibesave_downloads"]);
  });
  test("seo fixes make every check pass", () => {
    const fixed = seoFixes(base, "Demo", "A demo", "demo");
    const merged = [...base.filter((f) => !fixed.some((x) => x.path === f.path)), ...fixed];
    expect(seoChecks(merged).every((c) => c.ok)).toBe(true);
  });
  test("quick scan flags a Stripe secret key", () => {
    const issues = securityScan([{ path: "a.js", content: 'const k="sk_live_abcdefghijklmn"' }]);
    expect(issues[0]?.severity).toBe("high");
  });
  test("quick scan ignores eval, deep scan finds it", () => {
    const f = [{ path: "a.js", content: "eval(x)" }];
    expect(securityScan(f).length).toBe(0);
    expect(securityScan(f, true).length).toBe(1);
  });
});
