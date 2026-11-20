import { describe, it, expect } from "vitest";
import { watchBuildCancellation } from "./build-cancellation.server";

describe("explicit build cancellation", () => {
  it("blocks saves after Stop instead of treating disconnects as cancellation", async () => {
    let cancelled = false;
    const watch = watchBuildCancellation(async () => cancelled);
    const saved = [];
    try {
      await watch.checkpoint();
      expect(watch.signal.aborted).toBe(false);
      cancelled = true;
      await expect((async () => { await watch.checkpoint(); saved.push("unwanted version"); })()).rejects.toThrow("Build stopped.");
      expect(saved).toEqual([]);
    } finally { watch.close(); }
  });
  it("aborts in-flight work when the durable Stop request arrives", async () => {
    const watch = watchBuildCancellation(async () => true, 5);
    try {
      await new Promise((resolve) => watch.signal.addEventListener("abort", resolve, { once: true }));
      expect(watch.signal.aborted).toBe(true);
    } finally { watch.close(); }
  });
  it("does not continue when cancellation status cannot be checked", async () => {
    const watch = watchBuildCancellation(async () => { throw new Error("offline"); });
    try { await expect(watch.checkpoint()).rejects.toThrow("Could not check build status."); }
    finally { watch.close(); }
  });
});