import { describe, expect, it, vi } from "vitest";
import { publishWithDomain } from "./domain-publish";

describe("combined domain publishing", () => {
  it("saves the domain before publishing", async () => {
    const calls = [];
    await publishWithDomain(async () => { calls.push("save"); }, async () => { calls.push("publish"); });
    expect(calls).toEqual(["save", "publish"]);
  });
  it("does not publish when the domain save is rejected", async () => {
    const publish = vi.fn();
    await expect(publishWithDomain(async () => { throw new Error("Not the owner"); }, publish)).rejects.toThrow("Not the owner");
    expect(publish).not.toHaveBeenCalled();
  });
  it("reports a saved domain separately from failed publication", async () => {
    await expect(publishWithDomain(async () => {}, async () => { throw new Error("Slug taken"); })).rejects.toThrow("Domain saved, but publishing failed");
  });
  it("publishes without resaving an unchanged domain", async () => {
    const publish = vi.fn().mockResolvedValue({ ok: true });
    await expect(publishWithDomain(undefined, publish)).resolves.toEqual({ ok: true });
    expect(publish).toHaveBeenCalledOnce();
  });
});