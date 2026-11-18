import { describe, it, expect } from "vitest";
import { parseBuildReview, withAnswers } from "./build-review";

describe("parseBuildReview", () => {
  it("asks questions when the AI says the request is unclear", () => {
    const r = parseBuildReview('```json\n{"clear":false,"approach":"x","questions":[{"question":"Which style?","options":["Dark","Light"]}]}\n```');
    expect(r.clear).toBe(false);
    expect(r.questions).toHaveLength(1);
  });
  it("builds straight away when the request is clear", () => {
    const r = parseBuildReview('{"clear":true,"approach":"Add a button","questions":[{"question":"a","options":["b","c"]}]}');
    expect(r.clear).toBe(true);
    expect(r.questions).toHaveLength(0);
    expect(r.approach).toBe("Add a button");
  });
  it("never blocks the build when the reply is broken", () => {
    expect(parseBuildReview("oops").clear).toBe(true);
  });
  it("adds answers to the instruction", () => {
    expect(withAnswers("Build a shop", [{ question: "Pay?", answer: "Stripe" }])).toContain("Pay? → Stripe");
  });
});
