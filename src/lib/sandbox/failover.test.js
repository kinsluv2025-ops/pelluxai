import { describe, expect, it } from "vitest";
import { createSandboxWithFailover, SandboxError } from "./providers.server";


const fake = (id, create) => ({
  id, isConfigured: () => true, create, status: async () => { throw new Error(); }, stop: async () => {},
});
const req = { files: [{ path: "index.html", content: "hi" }] };
const ok = (id) => fake(id, async () => ({ externalId: id, previewUrl: null, status: "running", logs: "" }));
const down = (id) => fake(id, async () => { throw new SandboxError("down", 502); });

describe("sandbox failover", () => {
  it("uses the next service when the first is down", async () => {
    const r = await createSandboxWithFailover(req, [down("e2b"), down("daytona"), ok("fly")]);
    expect(r.provider.id).toBe("fly");
  });
  it("stops on bad project input instead of trying others", async () => {
    const bad = fake("e2b", async () => { throw new SandboxError("too big", 400); });
    await expect(createSandboxWithFailover(req, [bad, ok("fly")])).rejects.toThrow("too big");
  });
  it("fails clearly when nothing is set up", async () => {
    await expect(createSandboxWithFailover(req, [])).rejects.toThrow("not configured");
  });
});
