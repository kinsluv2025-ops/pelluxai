import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/providers.server", () => ({ resolveStoredKey: async () => "" }));

import { DEV_PLAN, signLiveKitToken } from "./livekit.server";

describe("developer live plan", () => {
  it("charges $19.99 per month", () => {
    expect(DEV_PLAN.amountCents).toBe(1999);
    expect(DEV_PLAN.interval).toBe("month");
  });

  it("signs a token scoped to one room", async () => {
    const token = await signLiveKitToken({ apiKey: "APIkey", apiSecret: "secret", identity: "u1", room: "r1" });
    const payload = JSON.parse(atob(token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
    expect(payload.iss).toBe("APIkey");
    expect(payload.video.room).toBe("r1");
    expect(payload.video.roomJoin).toBe(true);
  });
});
