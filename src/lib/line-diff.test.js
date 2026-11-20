import { describe, expect, it } from "vitest";
import { collapseDiff, lineDiff } from "./line-diff";

describe("lineDiff", () => {
  it("marks added and removed lines", () => {
    const d = lineDiff("a\nb\nc", "a\nx\nc");
    expect(d.filter((l) => l.kind === "del").map((l) => l.text)).toEqual(["b"]);
    expect(d.filter((l) => l.kind === "add").map((l) => l.text)).toEqual(["x"]);
  });
  it("collapses unchanged regions", () => {
    const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
    const after = before.replace("l10", "changed");
    const c = collapseDiff(lineDiff(before, after), 1);
    expect(c.length).toBe(6);
  });
});
