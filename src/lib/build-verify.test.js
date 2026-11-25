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
