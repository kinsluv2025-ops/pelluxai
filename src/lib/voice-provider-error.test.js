import { describe, expect, it } from "bun:test";
import { voiceProviderError } from "./voice-provider-error";

describe("voice provider failures", () => {
  it("returns a handled service error when ElevenLabs rejects the key", () => {
    expect(voiceProviderError(401).status).toBe(503);
  });
  it("does not misrepresent a permissions failure as the caller being signed out", () => {
    expect(voiceProviderError(403).status).toBe(503);
  });
  it("handles exhausted provider quota without a gateway failure", () => {
    expect(voiceProviderError(402).status).toBe(503);
  });
  it("handles provider request limits without a gateway failure", () => {
    expect(voiceProviderError(429).status).toBe(503);
  });
  it("handles unavailable upstream connections without a gateway failure", () => {
    expect(voiceProviderError(0).status).toBe(503);
  });
});