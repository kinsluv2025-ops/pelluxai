import { describe, expect, it } from "bun:test";
import { codeDeliveryMessage, deliverProjectCode } from "./project-code-delivery";

describe("project code delivery", () => {
  it("acknowledges accepted emails", async () => {
    await expect(deliverProjectCode(async () => ({ sent: true }))).resolves.toBeUndefined();
  });
  it("does not acknowledge blocked emails", async () => {
    await expect(deliverProjectCode(async () => ({ sent: false, reason: "recipient_suppressed" }))).rejects.toMatchObject({ code: "recipient_suppressed" });
  });
  it("preserves sender failures for the caller", async () => {
    const failure = { code: "domain_not_verified" };
    await expect(deliverProjectCode(async () => { throw failure; })).rejects.toBe(failure);
  });
  it("honors the sender's retry delay", () => {
    expect(codeDeliveryMessage({ status: 429, retryAfterSeconds: 120 })).toContain("120 seconds");
  });
});