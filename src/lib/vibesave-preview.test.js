import { describe, expect, it } from "vitest";
import vm from "node:vm";
import { createVibeSavePreview } from "./vibesave-preview";
import { compileProject } from "./browser-compiler";

function preview() {
  const values = new Map();
  const outbound = [];
  const window = { fetch: async (...args) => { outbound.push(args); return new Response("external"); } };
  const context = { window, URL, Request, Response, Headers, localStorage: {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
  } };
  vm.runInNewContext(createVibeSavePreview().replace(/^<script>|<\/script>$/g, ""), context);
  return { window, values, outbound };
}

describe("VibeSave isolated editor preview", () => {
  it("answers health locally and retains only temporary profile data", async () => {
    const { window, values, outbound } = preview();
    expect((await window.fetch("/api/health")).status).toBe(200);
    const result = await (await window.fetch("/api/auth/login", {
      method: "POST", body: JSON.stringify({ email: "test@example.test", password: "not-for-storage" }),
    })).json();
    expect(result.token).toBe("vibesave-preview-only");
    expect(JSON.stringify([...values])).not.toContain("not-for-storage");
    expect(outbound).toHaveLength(0);
    const headers = { Authorization: `Bearer ${result.token}` };
    await window.fetch("/api/downloads/increment", { method: "POST", headers });
    const profile = await (await window.fetch("/api/auth/profile", { headers })).json();
    expect(profile.downloads).toBe(1);
    expect((await window.fetch("/api/auth/profile")).status).toBe(401);
  });

  it("does not redirect unrelated external requests into demo data", async () => {
    const { window, outbound } = preview();
    await window.fetch("https://example.test/api/health");
    expect(outbound).toHaveLength(1);
    expect((await window.fetch("http://localhost:3001/api/health")).status).toBe(200);
    expect(outbound).toHaveLength(1);
  });

  it("never injects the local service into default or published compilation", () => {
    const files = [{ path: "src/main.tsx", content: 'console.log("VibeSave");' }];
    const original = JSON.stringify(files);
    const normal = compileProject(files);
    const demo = compileProject(files, { vibesaveDemo: true });
    if ("error" in normal || "error" in demo) throw new Error("Compilation failed");
    expect(normal.html).not.toContain("vibesave-preview-only");
    expect(demo.html).toContain("vibesave-preview-only");
    expect(JSON.stringify(files)).toBe(original);
  });

  it("compiles the project's single-quoted result messages after demo substitution", () => {
    const result = compileProject([
      { path: "src/main.tsx", content: 'import "./App";' },
      { path: "src/App.tsx", content: "const message = 'Video ready to download!'; const downloadVideo = () => { console.log(message); };" },
    ], { vibesaveDemo: true });
    expect("error" in result).toBe(false);
  });
});