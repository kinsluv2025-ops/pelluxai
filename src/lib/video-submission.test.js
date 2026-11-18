import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { checkRateLimit, RateLimitError } from "./rate-limit.server";
import { planClips } from "./video-length";
import { submitVideoPart } from "./video-submission";

let clock;
afterEach(() => clock?.mockRestore());

describe("long video rate-limit continuation", () => {
  for (const [seconds, count] of [[120, 12], [180, 18], [300, 30]]) {
    it(`submits every part of a ${seconds}-second video without duplicate charges`, async () => {
      let now = 1000;
      clock = spyOn(Date, "now").mockImplementation(() => now);
      const charged = [];
      const waits = [];
      const key = `video:test-${seconds}`;
      for (const [index] of planClips(seconds, undefined).entries()) {
        await submitVideoPart(async () => {
          try { checkRateLimit(key, 6, 60_000); }
          catch (error) {
            if (error instanceof RateLimitError) return { ok: false, retryAfterMs: error.retryAfterMs };
            throw error;
          }
          charged.push(index + 1);
          return { ok: true };
        }, async (ms) => { waits.push(ms); now += ms; });
      }
      expect(charged).toEqual(Array.from({ length: count }, (_, i) => i + 1));
      expect(waits.length).toBe(Math.ceil(count / 6) - 1);
    });
  }

  it("waits when earlier video jobs already used the six-request allowance", async () => {
    let now = 1000;
    clock = spyOn(Date, "now").mockImplementation(() => now);
    const key = "video:previous-jobs";
    for (let i = 0; i < 6; i++) checkRateLimit(key, 6, 60_000);
    let charged = 0;
    let waited = 0;
    for (const clip of planClips(60, undefined)) {
      await submitVideoPart(async () => {
        try { checkRateLimit(key, 6, 60_000); }
        catch (error) {
          if (error instanceof RateLimitError) return { ok: false, retryAfterMs: error.retryAfterMs };
          throw error;
        }
        charged++;
        return { ok: true, clip };
      }, async (ms) => { waited++; now += ms; });
    }
    expect(charged).toBe(6);
    expect(waited).toBe(1);
  });

  it("does not retry provider failures or ambiguous network failures", async () => {
    let calls = 0;
    const failed = { ok: false, error: "Provider unavailable" };
    expect(await submitVideoPart(async () => { calls++; return failed; })).toBe(failed);
    expect(calls).toBe(1);
    calls = 0;
    await expect(submitVideoPart(async () => { calls++; throw new Error("Transport lost"); })).rejects.toThrow("Transport lost");
    expect(calls).toBe(1);
  });
});