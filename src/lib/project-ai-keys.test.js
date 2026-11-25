import { afterEach, describe, expect, it } from "vitest";
import { availableGrokBuildModel, projectKeyText } from "./project-ai-keys.server";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
describe("Grok builder model availability", () => {
  it("sends only a text model advertised by the provider, never grok-build-0.1", async () => {
    const requests = [];
    globalThis.fetch = async (url, init) => {
      if (url.endsWith("/models")) return Response.json({ data: [{ id: "grok-2-latest" }, { id: "grok-imagine-image" }] });
      requests.push(JSON.parse(init.body));
      return Response.json({ choices: [{ message: { content: "Saved change" } }] });
    };
    expect(await projectKeyText("grok", "test-only", [{ role: "user", content: "Fix the page" }])).toBe("Saved change");
    expect(requests).toEqual([{ model: "grok-2-latest", messages: [{ role: "user", content: "Fix the page" }] }]);
  });
  it("does not submit a billed generation when no text model is available", async () => {
    let calls = 0;
    globalThis.fetch = async () => { calls += 1; return Response.json({ data: [{ id: "grok-imagine-image" }] }); };
    await expect(projectKeyText("grok", "test-only", [])).rejects.toThrow("No Grok text model");
    expect(calls).toBe(1);
  });
  it("returns a safe status on invalid credentials without repeating their value", async () => {
    globalThis.fetch = async () => new Response("sensitive upstream response", { status: 401 });
    await expect(availableGrokBuildModel("test-only")).rejects.toThrow("project-key grok models 401");
  });
});