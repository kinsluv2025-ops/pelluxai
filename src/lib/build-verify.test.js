import { describe, it, expect } from "vitest";
import { findMissingImports, mergeOperations } from "./build-verify";

describe("build verification", () => {
  const files = [{ path: "src/main.tsx", content: 'import App from "./App";' }, { path: "src/App.tsx", content: "export default 1" }];
  it("flags a new import of a file that does not exist", () => {
    const merged = mergeOperations(files, [{ type: "UPDATE_FILE", path: "src/App.tsx", content: 'import X from "./Missing";' }]);
    expect(findMissingImports(merged, new Set(["src/App.tsx"]))).toHaveLength(1);
  });
  it("passes when the imported file is created in the same build", () => {
    const merged = mergeOperations(files, [
      { type: "UPDATE_FILE", path: "src/App.tsx", content: 'import X from "./Card";' },
      { type: "CREATE_FILE", path: "src/Card.tsx", content: "export default 1" },
    ]);
    expect(findMissingImports(merged, new Set(["src/App.tsx", "src/Card.tsx"]))).toEqual([]);
  });
  it("catches a deleted file that is still imported", () => {
    const merged = mergeOperations(files, [{ type: "DELETE_FILE", path: "src/App.tsx" }]);
    expect(findMissingImports(merged, new Set(["src/main.tsx"]))).toHaveLength(1);
  });
});

import { findStaticPageIssues } from "./build-verify";
describe("static page checks", () => {
  it("flags a script file index.html never loads and an undefined onclick", () => {
    const issues = findStaticPageIssues([
      { path: "index.html", content: '<button onclick="go()">x</button>' },
      { path: "app.js", content: "function go(){}" },
    ]);
    expect(issues).toEqual(["index.html never loads app.js; add <script src=\"app.js\"></script> before </body>."]);
  });
  it("passes when scripts load and handlers exist", () => {
    expect(findStaticPageIssues([
      { path: "index.html", content: '<script src="app.js"></script><button onclick="go()">x</button>' },
      { path: "app.js", content: "function go(){}" },
    ])).toEqual([]);
  });
  it("flags a handler nobody defines", () => {
    expect(findStaticPageIssues([{ path: "index.html", content: '<button onclick="nope()">x</button>' }])).toHaveLength(1);
  });
});
