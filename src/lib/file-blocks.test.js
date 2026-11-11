import { describe, expect, it } from "vitest";
import { looksLikeFileBlocks, parseFileBlocks } from "./file-blocks";

const reply = `=== SUMMARY ===
Added a dark mode toggle.
=== FILE: UPDATE app.js ===
const s = "quote \\" and \\\\ backslash";
document.body.innerHTML = '<a href="x">{ }</a>';
=== END FILE ===
=== FILE: CREATE theme.css ===
\`\`\`css
body { color: red; }
\`\`\`
=== END FILE ===
=== DELETE: old.js ===
=== RENAME: a.txt -> b.txt ===`;

describe("parseFileBlocks", () => {
  it("keeps code with quotes and backslashes exactly as written", () => {
    const out = parseFileBlocks(reply);
    expect(out.operations[0]).toEqual({
      type: "UPDATE_FILE",
      path: "app.js",
      content: `const s = "quote \\" and \\\\ backslash";\ndocument.body.innerHTML = '<a href="x">{ }</a>';\n`,
    });
  });

  it("reads summary, create, delete and rename", () => {
    const out = parseFileBlocks(reply);
    expect(out.summary).toBe("Added a dark mode toggle.");
    expect(out.operations.map((o) => o.type)).toEqual(["UPDATE_FILE", "CREATE_FILE", "DELETE_FILE", "RENAME_FILE"]);
    expect(out.operations[1].content).toBe("body { color: red; }\n");
    expect(out.operations[3]).toEqual({ type: "RENAME_FILE", path: "a.txt", newPath: "b.txt" });
  });

  it("reports a file whose reply was cut off instead of saving it", () => {
    const out = parseFileBlocks("=== FILE: UPDATE index.html ===\n<html><body>");
    expect(out.operations).toEqual([]);
    expect(out.incomplete).toEqual(["index.html"]);
  });

  it("reads new-project name and description", () => {
    const out = parseFileBlocks("=== NAME ===\nTip Calc\n=== DESCRIPTION ===\nSplits bills.\n=== FILE: CREATE index.html ===\n<h1>Hi</h1>\n=== END FILE ===");
    expect(out.name).toBe("Tip Calc");
    expect(out.description).toBe("Splits bills.");
    expect(out.operations).toHaveLength(1);
  });

  it("tells old JSON replies apart from the file format", () => {
    expect(looksLikeFileBlocks('{"summary":"x","operations":[]}')).toBe(false);
    expect(looksLikeFileBlocks(reply)).toBe(true);
  });
});

describe("parseFileBlocks without END markers", () => {
  it("starts a new file when the next file header arrives", () => {
    const out = parseFileBlocks("=== FILE: UPDATE a.js ===\nlet a=1;\n=== FILE: UPDATE b.js ===\nlet b=2;\n=== END FILE ===");
    expect(out.operations).toEqual([
      { type: "UPDATE_FILE", path: "a.js", content: "let a=1;\n" },
      { type: "UPDATE_FILE", path: "b.js", content: "let b=2;\n" },
    ]);
    expect(out.incomplete).toEqual([]);
  });
});
