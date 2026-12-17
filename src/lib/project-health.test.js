import { describe, it, expect } from "vitest";
import { securityScan } from "./project-health";
const scan = (content) => securityScan([{ path: "a.js", content }], true).filter((i) => i.label === "Raw HTML injection").length;
describe("raw HTML check", () => {
  it("ignores fixed and sanitized markup", () => {
    expect(scan("a.innerHTML = '';\nb.innerHTML = '<p>Hi</p>';\nc.innerHTML = sanitizeHTML(x);\nd.innerHTML = `<h3>A</h3>\n<p>B</p>`;")).toBe(0);
  });
  it("flags markup built from variables", () => {
    expect(scan("a.innerHTML = `<b>${name}</b>`;\nb.innerHTML = userText;\nc.innerHTML = '<i>' + t;")).toBe(3);
  });
});

const service = (path, content) => securityScan([{ path, content }], true).filter((i) => i.label === "Service-role key mention").length;
describe("admin database key check", () => {
  it("ignores database scripts and server-only files", () => {
    expect(service("drizzle/migrations/0002_create_profiles.sql", "GRANT ALL ON public.profiles TO service_role;")).toBe(0);
    expect(service("src/integrations/supabase/client.server.ts", "const k = process.env['SUPABASE_SERVICE_ROLE_KEY'];")).toBe(0);
    expect(service("supabase/functions/pay/index.ts", "Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')")).toBe(0);
  });
  it("still flags the admin key in files that reach the browser", () => {
    expect(service("src/lib/client.ts", "const k = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;")).toBe(1);
    expect(service("src/routes/api/hook.ts", "const k = process.env.SUPABASE_SERVICE_ROLE_KEY; const role = 'service_role';")).toBe(1);
    expect(service("src/server.config.ts", "const role = 'service_role';")).toBe(1);
    expect(service("index.html", "<script>var service_role = 'x'</script>")).toBe(1);
  });
  it("still flags real secret keys inside server-only files", () => {
    const hits = securityScan([{ path: "src/lib/pay.server.ts", content: "const k = 'sk_live_" + "a".repeat(24) + "';" }], true);
    expect(hits.map((i) => i.label)).toEqual(["Stripe secret key"]);
  });
});

describe("server environment reads of the admin key name", () => {
  it("are not counted, in any file", () => {
    expect(service("src/routes/email/unsubscribe.ts", "const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY")).toBe(0);
    expect(service("src/routes/lovable/email/queue/process.ts", "const k = process.env['SUPABASE_SERVICE_ROLE_KEY']")).toBe(0);
    expect(service("src/routes/api/public/hooks/x.ts", 'const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";')).toBe(0);
    expect(service("src/routes/api/x.ts", "const a = process.env.SUPABASE_SERVICE_ROLE_KEY, b = process.env.SUPABASE_SERVICE_ROLE_KEY;")).toBe(0);
  });
});
