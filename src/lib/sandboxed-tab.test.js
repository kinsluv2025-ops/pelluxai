import { describe, expect, it } from "vitest";
import { sandboxedTabDocument } from "./sandboxed-tab";

describe("sandboxedTabDocument", () => {
  it("wraps HTML in an opaque-origin sandboxed frame", () => {
    const doc = sandboxedTabDocument('<script>alert("x")</script>');
    expect(doc).toContain('sandbox="allow-scripts');
    expect(doc).not.toContain("allow-same-origin");
    expect(doc).not.toMatch(/<script/i);
    expect(doc).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});
