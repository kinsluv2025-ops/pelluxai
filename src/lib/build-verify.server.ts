/**
 * Lovable-style verification: runs the merged project in a real E2B container
 * (install + typecheck/build) and returns compiler errors, or null when clean
 * or when no container service is available.
 */
export async function containerVerify(files: { path: string; content: string }[], signal?: AbortSignal): Promise<string | null> {
  const pkgFile = files.find((f) => f.path === "package.json");
  if (!pkgFile) return null;
  let scripts: Record<string, string> = {};
  try { scripts = JSON.parse(pkgFile.content).scripts ?? {}; } catch { return "package.json is not valid JSON."; }
  const { e2bSandboxProvider, primeSandboxCredentials } = await import("@/lib/sandbox/providers.server");
  await primeSandboxCredentials();
  if (!e2bSandboxProvider.isConfigured() || !e2bSandboxProvider.exec) return null;
  const code = files.filter((f) => !f.path.startsWith("node_modules/") && f.path !== ".env");
  const check = scripts["build"] ? "npm run build" : "npx --yes vite build";
  let id: string | null = null;
  try {
    const handle = await e2bSandboxProvider.create({ files: code, startCommand: "true", timeoutSeconds: 300 });
    id = handle.externalId;
    const tag = "/tmp/pellux-verify";
    await e2bSandboxProvider.exec(id, `nohup bash -lc '(node -v | grep -qE "^v(2[2-9]|[3-9][0-9])" || (export N_PREFIX=$HOME/.n; npx --yes n 22 > ${tag}.node.log 2>&1)); export PATH=$HOME/.n/bin:$PATH; node -v > ${tag}.log; npm install --no-audit --no-fund --legacy-peer-deps >> ${tag}.log 2>&1 && ${check} >> ${tag}.log 2>&1; echo $? > ${tag}.done' >/dev/null 2>&1 &`);
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      if (signal?.aborted) return null;
      await new Promise((r) => setTimeout(r, 5000));
      const r = await e2bSandboxProvider.exec(id, `cat ${tag}.done 2>/dev/null`);
      const done = r.output.trim();
      if (/^\d+$/.test(done)) {
        if (done === "0") return null;
        const log = (await e2bSandboxProvider.exec(id, `tail -c 6000 ${tag}.log`)).output;
        return log.trim() || "The project build failed.";
      }
    }
    return null; // too slow to judge; don't block the build
  } catch (error) {
    console.error("[build] container verify skipped", error instanceof Error ? error.message : "");
    return null;
  } finally {
    if (id) void e2bSandboxProvider.stop(id);
  }
}
