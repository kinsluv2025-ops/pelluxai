import { describe, expect, it } from "vitest";
import { detectBuildProject } from "./project-build-detect";

describe("detectBuildProject", () => {
  it("flags a Vite React project", () => {
    expect(
      detectBuildProject([
        { path: "index.html", content: '<script type="module" src="/src/main.tsx"></script>' },
        { path: "package.json", content: '{"dependencies":{"react":"18"},"devDependencies":{"vite":"5"}}' },
      ]),
    ).toBe("React");
  });
  it("does not flag a plain HTML page", () => {
    expect(detectBuildProject([{ path: "index.html", content: '<script src="app.js"></script>' }])).toBeNull();
  });
});
