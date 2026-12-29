import { describe, expect, it } from "vitest";
import { refundOnce } from "./refund-once";

describe("refundOnce", () => {
  it("returns one charge once, even when several failure paths ask", async () => {
    let refunds = 0;
    const refund = refundOnce(async () => { refunds += 1; });
    await refund();
    await refund();
    await Promise.all([refund(), refund()]);
    expect(refunds).toBe(1);
  });

  it("does not refund again after the first refund itself fails", async () => {
    let calls = 0;
    const refund = refundOnce(async () => { calls += 1; throw new Error("down"); });
    await expect(refund()).rejects.toThrow("down");
    await refund();
    expect(calls).toBe(1);
  });
});
