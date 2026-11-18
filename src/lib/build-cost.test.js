import { describe, it, expect } from "vitest";
import { buildCreditCost } from "./build-cost.js";
const up = (p, n = 100) => ({ type: "UPDATE_FILE", path: p, content: "x".repeat(n) });
const cr = (p) => ({ type: "CREATE_FILE", path: p, content: "x" });
describe("build micro-credits", () => {
  it("tiny one-file edit costs 0.25", () => expect(buildCreditCost([up("a")])).toBe(0.25));
  it("two-file edit costs 0.5", () => expect(buildCreditCost([up("a"), up("b")])).toBe(0.5));
  it("standard change costs 1", () => expect(buildCreditCost([up("a"), up("b"), cr("c")])).toBe(1));
  it("large change costs 1.5", () => expect(buildCreditCost([1,2,3,4,5].map((i) => cr("f" + i)))).toBe(1.5));
  it("very large change costs 2", () => expect(buildCreditCost([1,2,3,4,5,6,7,8].map((i) => cr("f" + i)))).toBe(2));
});
