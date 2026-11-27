import { describe, it, expect } from "vitest";
import { findLeakedSecrets, tablesMissingRules, overallStatus } from "./backend-setup";
describe("automatic backend setup", () => {
  it("flags app files containing private keys but not publishable keys", () => {
    const files = [
      { path: "a.ts", content: 'const k = "sk_live_abcdefghijklmnop"' },
      { path: "b.ts", content: 'const k = "pk_live_abcdefghijklmnop"' },
      { path: "c.ts", content: 'const k = "sb_publishable_abcdefghijk"' },
    ];
    expect(findLeakedSecrets(files)).toEqual(["a.ts"]);
  });
  it("finds tables without access rules", () => {
    expect(tablesMissingRules([{ table: "posts" }, { table: "notes" }], [{ table_name: "posts" }])).toEqual(["notes"]);
  });
  it("any failed step fails setup; warnings need attention", () => {
    expect(overallStatus([{ id: "a", label: "", status: "ok", detail: "" }, { id: "b", label: "", status: "failed", detail: "" }])).toBe("failed");
    expect(overallStatus([{ id: "a", label: "", status: "warning", detail: "" }])).toBe("attention");
    expect(overallStatus([{ id: "a", label: "", status: "fixed", detail: "" }])).toBe("ready");
  });
});
