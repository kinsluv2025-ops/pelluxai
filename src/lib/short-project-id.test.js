import { describe, it, expect } from "vitest";
import { parseShortProjectId, shortProjectIdRange } from "./short-project-id";
describe("short project id", () => {
  it("parses PLX-PROJECT-7DC253DB", () => expect(parseShortProjectId("PLX-PROJECT-7DC253DB")).toBe("7dc253db"));
  it("rejects full uuids", () => expect(parseShortProjectId("7dc253db-d097-4e50-8059-857a9c90a780")).toBeNull());
  it("builds a uuid range", () => expect(shortProjectIdRange("7dc253db")[1]).toBe("7dc253db-ffff-ffff-ffff-ffffffffffff"));
});
