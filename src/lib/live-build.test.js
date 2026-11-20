import { describe, expect, it } from "vitest";
import { readLive } from "../components/build-details-timeline";

describe("live build text", () => {
  it("shows summary and the file being written", () => {
    const r = readLive("=== SUMMARY ===\nAdds a search box.\n=== FILE: UPDATE src/main.tsx ===\nconst a = 1;\n");
    expect(r.summary).toBe("Adds a search box.");
    expect(r.files).toEqual(["src/main.tsx"]);
    expect(r.writing).toBe("src/main.tsx");
  });
  it("marks a file finished after END FILE", () => {
    const r = readLive("=== FILE: CREATE a.css ===\nx{}\n=== END FILE ===\n");
    expect(r.writing).toBe("");
  });
});
