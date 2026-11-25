// SECURITY: server-only (*.server.ts is blocked from client bundles).
// Sandbox credentials are read from process.env at call time and never
// returned to the browser. No shell command from the client is ever executed:
// the start command is chosen here from a fixed allow-list of runtime
// profiles.
import { SANDBOX_LIMITS } from "./types";
import type { SandboxFile, SandboxHandle, SandboxProvider } from "./types";

export class SandboxError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

/** Approved runtime profiles. The client may only pick one of these ids. */
export const RUNTIME_PROFILES = {
  static: {
    label: "Static site (HTML/CSS/JS)",
    command: "python3 -m http.server 3000",
    port: 3000,
    workdir: "/home/user/app",
  },
  node: {
    label: "Node.js (npm start)",
    command: "(sudo swapon --show | grep -q swapfile || (sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile))  >/dev/null 2>&1; (node -v | grep -qE "^v(2[2-9]|[3-9][0-9])" || (export N_PREFIX=$HOME/.n; npx --yes n 22 >/dev/null 2>&1)); export PATH=$HOME/.n/bin:$PATH; NODE_OPTIONS=--max-old-space-size=384 npm install --omit=dev --no-audit --no-fund --legacy-peer-deps && PORT=3000 npm start",
    port: 3000,
    workdir: "/home/user/app",
  },
  vite: {
    label: "Vite dev server",
    command: "(sudo swapon --show | grep -q swapfile || (sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile))  >/dev/null 2>&1; (node -v | grep -qE "^v(2[2-9]|[3-9][0-9])" || (export N_PREFIX=$HOME/.n; npx --yes n 22 >/dev/null 2>&1)); export PATH=$HOME/.n/bin:$PATH; NODE_OPTIONS=--max-old-space-size=384 npm install --omit=dev --no-audit --no-fund --legacy-peer-deps && npm run dev -- --host 0.0.0.0 --port 3000",
    port: 3000,
    workdir: "/home/user/app",
  },
} as const;

export type RuntimeProfileId = keyof typeof RUNTIME_PROFILES;

export function assertSafeFiles(files: SandboxFile[]) {
  if (!files.length) throw new SandboxError("This project has no files to run.", 400);
  if (files.length > SANDBOX_LIMITS.maxFiles)
    throw new SandboxError("This project has too many files to run in a sandbox.", 400);
  let total = 0;
  for (const file of files) {
    if (file.path.includes("..") || file.path.startsWith("/"))
      throw new SandboxError("Invalid file path in project.", 400);
    const size = new TextEncoder().encode(file.content).length;
    if (size > SANDBOX_LIMITS.maxFileBytes)
      throw new SandboxError(`${file.path} is too large to run in a sandbox.`, 400);
    total += size;
  }
  if (total > SANDBOX_LIMITS.maxTotalBytes)
    throw new SandboxError("This project is too large to run in a sandbox.", 400);
}

// ---------------------------------------------------------------- E2B ------

const E2B_API = "https://api.e2b.dev";

/** Key saved by an admin in Admin → Providers, loaded before each sandbox call. */
let adminSandboxKey = "";
let adminDaytonaKey = "";
let adminFlyToken = "";
let adminFlyApp = "";

/** Loads the admin-saved sandbox key so isConfigured()/create() can see it. */
export async function primeSandboxCredentials() {
  try {
    const { resolveStoredKey } = await import("@/lib/ai/providers.server");
    adminSandboxKey = await resolveStoredKey("sandbox", process.env["E2B_API_KEY"]);
    adminDaytonaKey = await resolveStoredKey("daytona", process.env["DAYTONA_API_KEY"]);
    adminFlyToken = await resolveStoredKey("fly_token", process.env["FLY_API_TOKEN"]);
    adminFlyApp = await resolveStoredKey("fly_app", process.env["FLY_APP_NAME"]);
  } catch {
    adminFlyToken = "";
    adminFlyApp = "";
    adminSandboxKey = "";
    adminDaytonaKey = "";
  }
}

function e2bKey() {
  return adminSandboxKey || process.env["E2B_API_KEY"] || "";
}

function e2bHost(sandboxId: string, port: number) {
  return `https://${port}-${sandboxId}.e2b.app`;
}

async function e2bJson<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`${E2B_API}${path}`, {
    ...init,
    headers: {
      "X-API-KEY": e2bKey(),
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    // Never surface raw provider bodies (may include ids/credentials).
    throw new SandboxError(
      res.status === 401 || res.status === 403
        ? "The sandbox service rejected the configured credentials."
        : "The sandbox service could not complete this request.",
      502,
    );
  }
  return (await res.json()) as T;
}

/** envd (in-sandbox) calls need the per-sandbox access token, not the API key. */
async function e2bEnvdToken(sandboxId: string): Promise<string> {
  for (const [path, method] of [[`/sandboxes/${encodeURIComponent(sandboxId)}/connect`, "POST"], [`/sandboxes/${encodeURIComponent(sandboxId)}`, "GET"]] as const) {
    const res = await fetch(`${E2B_API}${path}`, {
      method,
      headers: { "X-API-KEY": e2bKey(), "Content-Type": "application/json" },
      ...(method === "POST" ? { body: JSON.stringify({ timeout: SANDBOX_LIMITS.timeoutSeconds }) } : {}),
    });
    if (res.ok) {
      const body = (await res.json()) as { envdAccessToken?: string };
      if (body.envdAccessToken) return body.envdAccessToken;
    }
  }
  return "";
}

/** Starts a process via envd's Connect streaming endpoint; returns once the server accepts it. */
async function e2bStartProcess(sandboxId: string, auth: Record<string, string>, process: Record<string, unknown>) {
  const json = new TextEncoder().encode(JSON.stringify({ process }));
  const frame = new Uint8Array(5 + json.length);
  new DataView(frame.buffer).setUint32(1, json.length);
  frame.set(json, 5);
  const res = await fetch(`${e2bHost(sandboxId, 49983)}/process.Process/Start`, {
    method: "POST",
    headers: { "Content-Type": "application/connect+json", "Connect-Protocol-Version": "1", ...auth },
    body: frame,
  });
  // The stream stays open while the process runs; read only the first event, then let it go.
  let first = "";
  try {
    const reader = res.body?.getReader();
    const chunk = reader ? await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), 5000))]) : null;
    if (chunk && "value" in chunk && chunk.value) first = new TextDecoder().decode(chunk.value.slice(5));
    reader?.cancel().catch(() => undefined);
  } catch {
    // ignore stream errors once the request was accepted
  }
  return { ok: res.ok && !/"error"/.test(first), text: first };
}

export const e2bSandboxProvider: SandboxProvider = {
  id: "e2b",
  isConfigured: () => Boolean(e2bKey()),

  async create({ files, startCommand, port, timeoutSeconds }) {
    if (!e2bKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    assertSafeFiles(files);
    const runPort = port ?? SANDBOX_LIMITS.defaultPort;

    const created = await e2bJson<{ sandboxID: string; clientID?: string; endAt?: string; envdAccessToken?: string }>(
      "/sandboxes",
      {
        method: "POST",
        body: JSON.stringify({
          templateID: process.env["E2B_TEMPLATE_ID"] || "base",
          timeout: timeoutSeconds ?? SANDBOX_LIMITS.timeoutSeconds,
          metadata: { app: "click-ai" },
        }),
      },
    );

    const sandboxId = created.sandboxID;
    const envd = e2bHost(sandboxId, 49983);
    const workdir = "/home/user/app";
    const envdAuth = { "X-Access-Token": created.envdAccessToken ?? "" };

    // Upload in multipart batches; each part's filename is its absolute destination path.
    for (let i = 0; i < files.length; i += 100) {
      const form = new FormData();
      for (const file of files.slice(i, i + 100)) {
        form.append("file", new Blob([file.content], { type: "text/plain" }), `${workdir}/${file.path}`);
      }
      const res = await fetch(`${envd}/files?username=user`, { method: "POST", headers: envdAuth, body: form });
      if (!res.ok) throw new SandboxError("Could not upload project files to the sandbox.", 502);
    }

    let logs = "";
    const start = await e2bStartProcess(sandboxId, envdAuth, {
      cmd: "/bin/bash",
      args: ["-lc", startCommand ?? RUNTIME_PROFILES.static.command],
      cwd: workdir,
      envs: { PORT: String(runPort) },
    });
    logs = start.text.slice(0, 8000);
    if (!start.ok) {
      return {
        externalId: sandboxId,
        previewUrl: null,
        status: "failed",
        logs: logs || "The sandbox could not start the project.",
      };
    }

    return {
      externalId: sandboxId,
      previewUrl: e2bHost(sandboxId, runPort),
      status: "running",
      logs,
      expiresAt: created.endAt,
    };
  },

  async status(externalId) {
    if (!e2bKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const res = await fetch(`${E2B_API}/sandboxes/${encodeURIComponent(externalId)}`, {
      headers: { "X-API-KEY": e2bKey() },
    });
    if (res.status === 404) {
      return { externalId, previewUrl: null, status: "stopped", logs: "" };
    }
    if (!res.ok) throw new SandboxError("Could not read the sandbox status.", 502);
    const body = (await res.json()) as { state?: string; endAt?: string };
    const running = (body.state ?? "running") === "running";
    return {
      externalId,
      previewUrl: running ? e2bHost(externalId, SANDBOX_LIMITS.defaultPort) : null,
      status: running ? "running" : "stopped",
      logs: "",
      expiresAt: body.endAt,
    };
  },

  async exec(externalId, command) {
    if (!e2bKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const envd = e2bHost(externalId, 49983);
    const tag = `/tmp/pellux-cmd-${Date.now()}`;
    const envdAuth = { "X-Access-Token": await e2bEnvdToken(externalId) };
    const wrapped = `(sudo swapon --show | grep -q swapfile || (sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile)) >/dev/null 2>&1; export NODE_OPTIONS=--max-old-space-size=384; cd /home/user/app 2>/dev/null; (${command}) > ${tag}.out 2>&1; echo $? > ${tag}.done`;
    const start = await e2bStartProcess(externalId, envdAuth, { cmd: "/bin/bash", args: ["-lc", wrapped], cwd: "/home/user" });
    if (!start.ok) throw new SandboxError("The sandbox could not run that command.", 502);
    const read = async (path: string) => {
      const r = await fetch(`${envd}/files?path=${encodeURIComponent(path)}&username=user`, { headers: envdAuth });
      return r.ok ? await r.text() : null;
    };
    let code: string | null = null;
    for (let i = 0; i < 45 && code === null; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      code = await read(`${tag}.done`);
    }
    const output = (await read(`${tag}.out`)) ?? "";
    return { output: output.slice(-20000) + (code === null ? "\n[still running after 45s — output so far]" : ""), exitCode: code === null ? null : Number(code.trim()) };
  },
  async stop(externalId) {
    if (!e2bKey()) return;
    await fetch(`${E2B_API}/sandboxes/${encodeURIComponent(externalId)}`, {
      method: "DELETE",
      headers: { "X-API-KEY": e2bKey() },
    }).catch(() => undefined);
  },
};

// ------------------------------------------------------------- Daytona -----

function daytonaKey() {
  return adminDaytonaKey || process.env["DAYTONA_API_KEY"] || "";
}
function daytonaApi() {
  return (process.env["DAYTONA_API_URL"] || "https://app.daytona.io/api").replace(/\/$/, "");
}

async function daytonaFetch(path: string, init: RequestInit = {}) {
  const res = await fetch(`${daytonaApi()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${daytonaKey()}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    throw new SandboxError(
      res.status === 401 || res.status === 403
        ? "The sandbox service rejected the configured credentials."
        : "The sandbox service could not complete this request.",
      502,
    );
  }
  return res;
}

export const daytonaSandboxProvider: SandboxProvider = {
  id: "daytona",
  isConfigured: () => Boolean(daytonaKey()),

  async create({ files, startCommand, port, timeoutSeconds }) {
    if (!daytonaKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    assertSafeFiles(files);
    const runPort = port ?? SANDBOX_LIMITS.defaultPort;

    const createRes = await daytonaFetch("/sandbox", {
      method: "POST",
      body: JSON.stringify({
        snapshot: process.env["DAYTONA_SNAPSHOT"] || undefined,
        // Organizations without a default region reject creation unless a target is given.
        target: process.env["DAYTONA_TARGET"] || undefined,
        public: true,
        autoStopInterval: Math.ceil((timeoutSeconds ?? SANDBOX_LIMITS.timeoutSeconds) / 60),
        labels: { app: "click-ai" },
      }),
    });
    const created = (await createRes.json()) as { id: string };
    const id = created.id;
    const workdir = "/home/daytona/app";

    for (const file of files) {
      const form = new FormData();
      form.append("file", new Blob([file.content], { type: "text/plain" }), file.path.split("/").pop()!);
      const res = await fetch(
        `${daytonaApi()}/toolbox/${encodeURIComponent(id)}/toolbox/files/upload?path=${encodeURIComponent(
          `${workdir}/${file.path}`,
        )}`,
        { method: "POST", headers: { Authorization: `Bearer ${daytonaKey()}` }, body: form },
      );
      if (!res.ok) throw new SandboxError("Could not upload project files to the sandbox.", 502);
    }

    const exec = await daytonaFetch(`/toolbox/${encodeURIComponent(id)}/toolbox/process/execute`, {
      method: "POST",
      body: JSON.stringify({
        command: `nohup bash -lc ${JSON.stringify(startCommand ?? RUNTIME_PROFILES.static.command)} > /tmp/app.log 2>&1 &`,
        cwd: workdir,
        timeout: 60,
      }),
    });
    const logs = (await exec.text()).slice(0, 8000);

    let previewUrl: string | null = null;
    try {
      const preview = await daytonaFetch(`/sandbox/${encodeURIComponent(id)}/ports/${runPort}/preview-url`);
      const body = (await preview.json()) as { url?: string };
      previewUrl = body.url ?? null;
    } catch {
      previewUrl = null;
    }

    return { externalId: id, previewUrl, status: previewUrl ? "running" : "starting", logs };
  },

  async status(externalId) {
    if (!daytonaKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const res = await daytonaFetch(`/sandbox/${encodeURIComponent(externalId)}`);
    const body = (await res.json()) as { state?: string };
    const running = (body.state ?? "").toLowerCase().includes("start") || body.state === "started";
    let previewUrl: string | null = null;
    if (running) {
      try {
        const preview = await daytonaFetch(
          `/sandbox/${encodeURIComponent(externalId)}/ports/${SANDBOX_LIMITS.defaultPort}/preview-url`,
        );
        previewUrl = ((await preview.json()) as { url?: string }).url ?? null;
      } catch {
        previewUrl = null;
      }
    }
    return { externalId, previewUrl, status: running ? "running" : "stopped", logs: "" };
  },

  async exec(externalId, command) {
    if (!daytonaKey()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const res = await daytonaFetch(`/toolbox/${encodeURIComponent(externalId)}/toolbox/process/execute`, {
      method: "POST",
      body: JSON.stringify({ command: `bash -lc ${JSON.stringify(command + " 2>&1")}`, cwd: "/home/daytona/app", timeout: 50 }),
    });
    const body = (await res.json()) as { exitCode?: number; result?: string };
    return { output: String(body.result ?? "").slice(-20000), exitCode: body.exitCode ?? null };
  },
  async stop(externalId) {
    if (!daytonaKey()) return;
    await fetch(`${daytonaApi()}/sandbox/${encodeURIComponent(externalId)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${daytonaKey()}` },
    }).catch(() => undefined);
  },
};

// -------------------------------------------------------------- Fly.io -----

const FLY_API = "https://api.machines.dev/v1";
function flyToken() {
  return adminFlyToken || process.env["FLY_API_TOKEN"] || "";
}
function flyApp() {
  return (adminFlyApp || process.env["FLY_APP_NAME"] || "").trim();
}

async function flyFetch(path: string, init: RequestInit = {}) {
  const res = await fetch(`${FLY_API}/apps/${encodeURIComponent(flyApp())}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${flyToken()}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    throw new SandboxError(
      res.status === 401 || res.status === 403
        ? "The sandbox service rejected the configured credentials."
        : "The sandbox service could not complete this request.",
      502,
    );
  }
  return res;
}

function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const flySandboxProvider: SandboxProvider = {
  id: "fly",
  isConfigured: () => Boolean(flyToken() && flyApp()),

  async create({ files, startCommand, port, timeoutSeconds }) {
    if (!flyToken() || !flyApp()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    assertSafeFiles(files);
    const runPort = port ?? SANDBOX_LIMITS.defaultPort;
    const workdir = "/home/user/app";
    const minutes = Math.ceil((timeoutSeconds ?? SANDBOX_LIMITS.timeoutSeconds) / 60);
    const command = startCommand ?? RUNTIME_PROFILES.static.command;
    const res = await flyFetch("/machines", {
      method: "POST",
      body: JSON.stringify({
        config: {
          image: process.env["FLY_SANDBOX_IMAGE"] || "nikolaik/python-nodejs:python3.12-nodejs22-slim",
          auto_destroy: true,
          restart: { policy: "no" },
          guest: { cpu_kind: "shared", cpus: 1, memory_mb: 1024 },
          env: { PORT: String(runPort) },
          files: files.map((f) => ({ guest_path: `${workdir}/${f.path}`, raw_value: toBase64(f.content) })),
          init: {
            cmd: ["bash", "-lc", `cd ${workdir} && (timeout ${minutes}m bash -lc ${JSON.stringify(command)})`],
          },
          services: [
            {
              protocol: "tcp",
              internal_port: runPort,
              ports: [
                { port: 443, handlers: ["tls", "http"] },
                { port: 80, handlers: ["http"] },
              ],
            },
          ],
          metadata: { app: "click-ai" },
        },
      }),
    });
    const created = (await res.json()) as { id: string };
    return {
      externalId: created.id,
      previewUrl: `https://${flyApp()}.fly.dev`,
      status: "running",
      logs: "",
    };
  },

  async status(externalId) {
    if (!flyToken() || !flyApp()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const res = await fetch(`${FLY_API}/apps/${encodeURIComponent(flyApp())}/machines/${encodeURIComponent(externalId)}`, {
      headers: { Authorization: `Bearer ${flyToken()}` },
    });
    if (res.status === 404) return { externalId, previewUrl: null, status: "stopped", logs: "" };
    if (!res.ok) throw new SandboxError("Could not read the sandbox status.", 502);
    const body = (await res.json()) as { state?: string };
    const state = body.state ?? "";
    const running = state === "started" || state === "starting" || state === "created";
    return {
      externalId,
      previewUrl: running ? `https://${flyApp()}.fly.dev` : null,
      status: running ? "running" : "stopped",
      logs: "",
    };
  },

  async exec(externalId, command) {
    if (!flyToken() || !flyApp()) throw new SandboxError("Sandbox execution is not configured yet.", 503);
    const res = await flyFetch(`/machines/${encodeURIComponent(externalId)}/exec`, {
      method: "POST",
      body: JSON.stringify({ command: ["bash", "-lc", `cd /home/user/app 2>/dev/null; ${command} 2>&1`], timeout: 50 }),
    });
    const body = (await res.json()) as { stdout?: string; stderr?: string; exit_code?: number };
    return { output: `${body.stdout ?? ""}${body.stderr ?? ""}`.slice(-20000), exitCode: body.exit_code ?? null };
  },
  async stop(externalId) {
    if (!flyToken() || !flyApp()) return;
    await fetch(
      `${FLY_API}/apps/${encodeURIComponent(flyApp())}/machines/${encodeURIComponent(externalId)}?force=true`,
      { method: "DELETE", headers: { Authorization: `Bearer ${flyToken()}` } },
    ).catch(() => undefined);
  },
};

// ------------------------------------------------------------ Failover -----

const ALL_PROVIDERS: SandboxProvider[] = [e2bSandboxProvider, daytonaSandboxProvider, flySandboxProvider];

/** Provider that owns an existing sandbox row (falls back to the active one). */
export function sandboxProviderById(id: string | null | undefined): SandboxProvider {
  return ALL_PROVIDERS.find((p) => p.id === id) ?? activeSandboxProvider();
}

/** Configured providers in try order: SANDBOX_PROVIDER first, then E2B, Daytona, Fly.io. */
export function orderedSandboxProviders(): SandboxProvider[] {
  const preferred = (process.env["SANDBOX_PROVIDER"] || "").toLowerCase();
  const list = ALL_PROVIDERS.filter((p) => p.isConfigured());
  list.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
  return list;
}

/**
 * Starts a sandbox on the first provider that works. Credential, quota or
 * outage errors move on to the next configured provider; bad project input
 * (4xx SandboxError) stops immediately because every provider would refuse it.
 */
export async function createSandboxWithFailover(
  request: Parameters<SandboxProvider["create"]>[0],
  providers: SandboxProvider[] = orderedSandboxProviders(),
): Promise<{ provider: SandboxProvider; handle: SandboxHandle }> {
  if (!providers.length) throw new SandboxError("Sandbox execution is not configured yet.", 503);
  let lastError: unknown = null;
  for (const provider of providers) {
    try {
      const handle = await provider.create(request);
      if (handle.status === "failed" && provider !== providers[providers.length - 1]) {
        void provider.stop(handle.externalId);
        lastError = new SandboxError(handle.logs || "The sandbox could not start the project.", 502);
        continue;
      }
      return { provider, handle };
    } catch (err) {
      if (err instanceof SandboxError && err.status >= 400 && err.status < 500) throw err;
      lastError = err;
    }
  }
  throw lastError instanceof SandboxError
    ? lastError
    : new SandboxError("The sandbox service is unavailable.", 502);
}

/** Swap providers with SANDBOX_PROVIDER=e2b|daytona; falls back to whichever is configured. */
export function activeSandboxProvider(): SandboxProvider {
  const preferred = (process.env["SANDBOX_PROVIDER"] || "").toLowerCase();
  if (preferred === "daytona") return daytonaSandboxProvider;
  if (preferred === "e2b") return e2bSandboxProvider;
  if (e2bSandboxProvider.isConfigured()) return e2bSandboxProvider;
  if (preferred === "fly") return flySandboxProvider;
  if (daytonaSandboxProvider.isConfigured()) return daytonaSandboxProvider;
  if (flySandboxProvider.isConfigured()) return flySandboxProvider;
  return e2bSandboxProvider;
}

export function sandboxStatusSummary() {
  const provider = activeSandboxProvider();
  const ready = orderedSandboxProviders().map((p) => p.id);
  return { provider: provider.id, configured: ready.length > 0, providers: ready };
}
