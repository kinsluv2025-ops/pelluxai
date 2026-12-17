/**
 * Browser previews compile every imported file, but a real TanStack Start build strips server-only
 * code from the browser bundle. These helpers stand in for that step so server packages never load in the preview.
 */
const MSG = "This part needs the project's own server and is not available in the Pellux preview.";

export const NODE_BUILTINS = new Set([
  "assert", "async_hooks", "buffer", "child_process", "crypto", "dns", "events", "fs", "http", "http2", "https", "net", "os",
  "path", "perf_hooks", "process", "querystring", "stream", "string_decoder", "timers", "tls", "url", "util", "worker_threads", "zlib",
]);

/** Names a module exports at runtime (types are erased and never imported at runtime). */
export function runtimeExportNames(src: string): { names: string[]; hasDefault: boolean } {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const names = new Set<string>();
  for (const m of code.matchAll(/^\s*export\s+(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|const|let|var|class|enum)\s+([A-Za-z_$][\w$]*)/gm)) {
    if (m[1]) names.add(m[1]);
  }
  for (const m of code.matchAll(/^\s*export\s*\{([^}]*)\}/gm)) {
    for (const part of (m[1] ?? "").split(",")) {
      const item = part.trim();
      if (!item || item.startsWith("type ")) continue;
      const name = item.split(/\s+as\s+/).pop()?.trim();
      if (name && name !== "default") names.add(name);
    }
  }
  const hasDefault = /^\s*export\s+default\b/m.test(code) || /^\s*export\s*\{[^}]*\bas\s+default\b/m.test(code);
  return { names: [...names], hasDefault };
}

function stubModule(src: string) {
  const { names, hasDefault } = runtimeExportNames(src);
  return (
    `const __msg = ${JSON.stringify(MSG)};\n` +
    `const __stub = () => { const f = async () => { throw new Error(__msg); }; return f; };\n` +
    names.map((n) => `export const ${n} = __stub();`).join("\n") +
    (hasDefault ? `\nexport default __stub();` : "") +
    `\n`
  );
}

/** True when every runtime export of a server-functions file is a server function declaration. */
export function onlyServerFns(src: string) {
  const { names, hasDefault } = runtimeExportNames(src);
  if (hasDefault || !names.length) return false;
  if (/^\s*export\s*(\{|\*)/m.test(src)) return false;
  return names.every((n) => new RegExp(`export\\s+const\\s+${n.replace(/\$/g, "\\$")}\\s*(?::[^=]+)?=\\s*createServerFn\\b`).test(src));
}

/**
 * Replacement source for a file that only runs on the project's server, or null to compile it normally.
 * Only applies to TanStack Start projects.
 */
export function serverOnlyReplacement(path: string, src: string): string | null {
  if (/\.server\.(?:ts|tsx|js|jsx|mjs)$/.test(path)) return stubModule(src);
  if (/\.functions\.(?:ts|tsx|js|jsx)$/.test(path) && onlyServerFns(src)) return stubModule(src);
  if (/^src\/routes\//.test(path) && /\bserver\s*:\s*\{/.test(src) && /\bhandlers\s*:/.test(src) && !/\b(?:component|loader|beforeLoad|head|pendingComponent|errorComponent)\s*[:(]/.test(src)) {
    const id = src.match(/createFileRoute\(\s*(["'`])([^"'`]+)\1\s*\)/)?.[2];
    if (id) return `import { createFileRoute } from "@tanstack/react-router";\nexport const Route = createFileRoute(${JSON.stringify(id)})({});\n`;
  }
  return null;
}
