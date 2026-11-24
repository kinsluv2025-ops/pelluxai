export const VIBESAVE_PREVIEW_PROJECT_ID = "4cbbd551-5c10-459f-816c-90bfaa1ef40a";

/** Installed only in this project's editor iframe, never in published output. */
export function createVibeSavePreview(): string {
  return `<script>(${installVibeSavePreview.toString()})();</script>`;
}

function installVibeSavePreview() {
  const originalFetch = window.fetch.bind(window);
  const key = "vibesave-preview-account";
  const demoToken = "vibesave-preview-only";
  const read = () => {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
  };
  const save = (user: unknown) => localStorage.setItem(key, JSON.stringify(user));
  const reply = (data: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(data), {
    status, headers: { "Content-Type": "application/json" },
  }));
  window.fetch = async (input, init) => {
    const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const relative = address.startsWith("/api/");
    let path = address;
    if (!relative) {
      const url = new URL(address, "https://preview.invalid");
      if (url.origin !== "http://localhost:3001") return originalFetch(input, init);
      path = url.pathname;
    }
    const method = (init?.method || (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (path === "/api/health" && method === "GET") return reply({ status: "ok", preview: true });
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(typeof init?.body === "string" ? init.body : input instanceof Request ? await input.clone().text() : "{}");
    } catch { return reply({ error: "Invalid request" }, 400); }
    if (["/api/auth/login", "/api/auth/register"].includes(path) && method === "POST") {
      // No passwords, real sessions, or workspace credentials are persisted or sent.
      const user = { id: "preview-user", name: typeof body["name"] === "string" ? body["name"] : "Preview account",
        email: "preview@example.test", joinDate: "2026-11-24", downloads: read()?.downloads || 0 };
      save(user);
      return reply({ user, token: demoToken });
    }
    if (path === "/api/auth/logout" && method === "POST") return reply({ success: true });
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    const user = read();
    if (!user || headers.get("Authorization") !== "Bearer " + demoToken) return reply({ error: "Open a temporary preview account first" }, 401);
    if (path === "/api/auth/profile" && method === "GET") return reply(user);
    if (path === "/api/users" && method === "GET") return reply([user]);
    if (path === "/api/admin/stats" && method === "GET") return reply({ totalUsers: 1, totalDownloads: user.downloads, users: [user] });
    if (path === "/api/downloads/increment" && method === "POST") {
      user.downloads += 1;
      save(user);
      return reply({ success: true });
    }
    if (path === "/api/tweets" && method === "POST") {
      return reply({ id: "preview-sample", text: "Sample result — real video downloads require VibeSave's server.",
        author: "VibeSave Demo", username: "preview", avatar: "", media: [], likes: 0, retweets: 0, timestamp: "Preview" });
    }
    return reply({ error: "This action requires VibeSave's server" }, 503);
  };
}