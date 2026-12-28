import { describe, expect, it } from "vitest";
import { parseBuildReply } from "./build-reply";

describe("parseBuildReply", () => {
  it("rejects a chat-only reply with no file edits", () => {
    const res = parseBuildReply("Sure! Here is how you could change the headline in index.html.");
    expect(res.operations).toEqual([]);
    expect(res.cutOff).toEqual([]);
  });

  it("drops invalid file operations so zero valid edits cannot pass as a build", () => {
    const res = parseBuildReply(
      '{"summary":"Updated","operations":[{"type":"UPDATE_FILE","path":"../escape.txt","content":"bad"}]}',
    );
    expect(res.operations).toEqual([]);
  });

  it("parses valid file-block edits for the open project", () => {
    const res = parseBuildReply(
      [
        "=== SUMMARY ===",
        "Updated the title on the home page.",
        "=== FILE: UPDATE index.html ===",
        "<!doctype html><html><body><h1>Hello</h1></body></html>",
        "=== END FILE ===",
      ].join("\n"),
    );
    expect(res.summary).toBe("Updated the title on the home page.");
    expect(res.operations).toHaveLength(1);
    expect(res.operations[0]).toMatchObject({
      type: "UPDATE_FILE",
      path: "index.html",
    });
  });

  it("reports cut-off files when END FILE is missing", () => {
    const res = parseBuildReply("=== FILE: UPDATE src/App.tsx ===\nexport function App() {");
    expect(res.operations).toEqual([]);
    expect(res.cutOff).toEqual(["src/App.tsx"]);
  });
});