import { describe, expect, it } from "bun:test";
import { planClips, videoCreditCost } from "./video-length";

describe("long videos", () => {
  it("splits 1 minute into six 10-second clips on the default model", () => {
    expect(planClips(60, "google/x")).toEqual([10, 10, 10, 10, 10, 10]);
  });
  it("splits 1 minute into four 15-second clips on xAI", () => {
    expect(planClips(60, "xai/grok-imagine-video-1.5")).toEqual([15, 15, 15, 15]);
  });
  it("short videos stay one clip", () => {
    expect(planClips(8, undefined)).toEqual([8]);
  });
  it("charges one video price per clip", () => {
    expect(videoCreditCost(60, undefined, 60)).toBe(360);
    expect(videoCreditCost(5, undefined, 60)).toBe(60);
  });
});
