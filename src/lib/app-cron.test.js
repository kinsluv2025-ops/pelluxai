import { describe, it, expect, vi } from "vitest";
import { nextRun, ownJobUrl, runDueAppJobs, safeJobUrl } from "./app-cron.server";
describe("app scheduled jobs", () => {
  it("schedules the next run every N minutes", () => {
    expect(nextRun(new Date("2026-01-01T00:00:00Z"), 15).toISOString()).toBe("2026-01-01T00:15:00.000Z");
  });
  it("allows only public https URLs", () => {
    expect(safeJobUrl("http://example.com")).toBeNull();
    expect(safeJobUrl("https://127.0.0.1/x")).toBeNull();
    expect(safeJobUrl("https://example.com/hook")?.hostname).toBe("example.com");
    expect(safeJobUrl("https://user:pw@example.com/x")).toBeNull();
    expect(safeJobUrl("https://example.com:8443/x")).toBeNull();
    expect(safeJobUrl("https://metadata.internal/x")).toBeNull();
    expect(safeJobUrl("https://100.64.0.1/x")).toBeNull();
  });
  it("lets an HTTP job call only its own project's functions on Pellux", () => {
    const id = "251ad423-3c6b-4c0d-9bb1-20a19ad38453";
    const other = "11111111-2222-3333-4444-555555555555";
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/bot-tick`, id)?.hostname).toBe("pelluxai.com");
    expect(ownJobUrl("https://example.com/hook", id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${other}/bot-tick`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/../../bot-cron`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com.evil.example/api/public/project-fn/${id}/x`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/x`, "not-an-id")).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/`, id)).toBeNull();
    expect(ownJobUrl(`https://pelluxai.com/api/public/project-fn/${id}/bot-tick/extra`, id)).toBeNull();
  });
  it("runs an own-function job as a health check and records its response", async () => {
    const id = "251ad423-3c6b-4c0d-9bb1-20a19ad38453";
    const job = {
      id: "11111111-2222-3333-4444-555555555555",
      project_id: id,
      every_minutes: 60,
      kind: "http",
      target: `https://pelluxai.com/api/public/project-fn/${id}/bot-control`,
      next_run_at: new Date(Date.now() - 1000).toISOString(),
    };
    const updates = [];
    const db = {
      from: (table) => {
        expect(table).toBe("app_cron_jobs");
        return {
          select: () => ({
            eq() { return this; },
            lte() { return this; },
            order() { return this; },
            limit: async () => ({ data: [job] }),
          }),
          update: (values) => {
            updates.push(values);
            const query = {
              eq: () => query,
              select: async () => ({ data: [{ id: job.id }] }),
              then: (resolve, reject) => Promise.resolve({ data: [] }).then(resolve, reject),
            };
            return query;
          },
        };
      },
    };
    const fetchMock = vi.fn(async (input) => {
      const url = String(input);
      if (url.startsWith("https://dns.google/resolve")) {
        const isA = new URL(url).searchParams.get("type") === "A";
        return new Response(JSON.stringify({ Status: 0, Answer: [{ type: isA ? 1 : 28, data: isA ? "8.8.8.8" : "2001:4860:4860::8888" }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await runDueAppJobs(db)).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
    const call = fetchMock.mock.calls.find(([input]) => String(input) === job.target);
    expect(call).toBeDefined();
    const init = call?.[1];
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ "content-type": "application/json", "x-pellux-job": job.id });
    expect(JSON.parse(String(init?.body))).toEqual({ health: true });
    expect(init?.redirect).toBe("manual");
    expect(updates.at(-1)).toMatchObject({ last_status: "ok", last_output: "HTTP 200" });
  });
});
