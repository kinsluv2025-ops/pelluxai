import { transform } from "sucrase";
import { createPreviewBrowserCompat } from "./preview-browser-compat";
import type { PreviewStorageSnapshot } from "./preview-storage";
import { GHD_PREVIEW_CLIENT } from "./ghd-preview-demo";

type File = { path: string; content: string };
export type CompileResult = { html: string } | { error: string };

const CODE_EXT = [".tsx", ".ts", ".jsx", ".js", ".mjs"];
const TRY_EXT = ["", ...CODE_EXT, ".css", ...CODE_EXT.map((e) => "/index" + e)];
const PREFIX = "@pellux-src/";

function normalize(p: string) {
  const out: string[] = [];
  for (const part of p.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function dirname(p: string) {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
}

/** Resolve a specifier to a project file path, or null when it's an external package. */
export function resolveLocal(spec: string, from: string, paths: Set<string>): string | null | undefined {
  let base: string | null = null;
  if (spec.startsWith("./") || spec.startsWith("../")) base = normalize(dirname(from) + "/" + spec);
  else if (spec.startsWith("/")) base = normalize(spec);
  else if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith("~/")) base = "src/" + spec.slice(2);
  if (base === null) return null;
  for (const ext of TRY_EXT) if (paths.has(base + ext)) return base + ext;
  return undefined; // local but missing
}

function pkgVersion(pkg: Record<string, string>, name: string) {
  const v = pkg[name];
  const m = v?.match(/\d+(\.\d+){0,2}/);
  return m ? "@" + m[0] : "";
}

function pkgName(spec: string) {
  const parts = spec.split("/");
  return spec.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? spec);
}

const toDataUrl = (code: string) => "data:text/javascript;charset=utf-8," + encodeURIComponent(code);

/** Compile a React/TS source project fully in the browser into a single runnable HTML page. */
export function compileProject(files: File[], options?: { storage?: PreviewStorageSnapshot; ghdDemo?: boolean }): CompileResult {
  const paths = new Set(files.map((f) => f.path));
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const index = byPath.get("index.html") ?? '<!doctype html><html><head></head><body><div id="root"></div></body></html>';

  let deps: Record<string, string> = {};
  try {
    const pkg = JSON.parse(byPath.get("package.json") ?? "{}");
    deps = { ...(pkg.devDependencies ?? {}), ...(pkg.dependencies ?? {}) };
  } catch {
    /* ignore bad package.json */
  }

  const scriptMatch = index.match(/<script[^>]+src=["']([^"']+\.(?:tsx|ts|jsx|js))["'][^>]*>\s*<\/script>/i);
  const entryCandidates = [scriptMatch?.[1], "src/main.tsx", "src/main.jsx", "src/index.tsx", "src/index.jsx", "src/main.ts"];
  let entry: string | undefined;
  for (const c of entryCandidates) {
    if (!c) continue;
    const r = resolveLocal(c.startsWith(".") || c.startsWith("/") ? c : "/" + c, "", paths);
    if (r) { entry = r; break; }
  }
  if (!entry) {
    return { error: `Missing the app's starting file (${scriptMatch?.[1] ?? "src/main.tsx"}). Import the full project as a ZIP including the src folder.` };
  }

  const reactVer = pkgVersion(deps, "react") || "@18";
  const tailwindConfig = ["tailwind.config.ts", "tailwind.config.js"].find((p) => paths.has(p));
  const external = new Set<string>();
  const imports: Record<string, string> = {};
  const missing: string[] = [];
  const visited = new Set<string>();

  const rewrite = (code: string, from: string) =>
    code.replace(
      /(\bimport\s*(?:[^'"()]*?\bfrom\s*)?|\bexport\s+[^'"()]*?\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\2/g,
      (all, head: string, q: string, spec: string) => {
        const local = resolveLocal(spec, from, paths);
        if (local === undefined) {
          if (/\.(svg|png|jpe?g|gif|webp|ico)$/i.test(spec)) return `${head}${q}data:text/javascript,export default ""${q}`;
          missing.push(`${spec} (from ${from})`);
          return `${head}${q}data:text/javascript,export default {}${q}`;
        }
        if (local === null) {
          external.add(pkgName(spec as string));
          return all;
        }
        queue.push(local as string);
        return `${head}${q}${PREFIX}${local}${q}`;
      },
    );

  const queue: string[] = tailwindConfig ? [entry, tailwindConfig] : [entry];
  while (queue.length) {
    const p = queue.pop();
    if (p === undefined) continue;
    if (visited.has(p)) continue;
    visited.add(p);
    const src = options?.ghdDemo && p === "src/integrations/supabase/client.ts" ? GHD_PREVIEW_CLIENT : byPath.get(p) ?? "";
    let out: string;
    if (p.endsWith(".css")) {
      const css = src.replace(/@tailwind[^;]*;/g, "").replace(/@import\s+["']tailwindcss[^;]*;/g, "");
      out = `const s=document.createElement("style");s.setAttribute("type","text/tailwindcss");s.textContent=${JSON.stringify(css)};document.head.appendChild(s);export default {};`;
    } else if (/\.(json)$/.test(p)) {
      out = `export default ${src || "{}"};`;
    } else {
      try {
        const transforms: ("typescript" | "jsx")[] = [];
        if (/\.tsx?$/.test(p)) transforms.push("typescript");
        if (/\.(tsx|jsx|js)$/.test(p)) transforms.push("jsx");
        out = transform(src, {
          transforms,
          jsxRuntime: "automatic",
          production: true,
          filePath: p,
          disableESTransforms: true,
        }).code;
      } catch (e) {
        return { error: `Could not compile ${p}: ${e instanceof Error ? e.message : String(e)}` };
      }
      out = out.replace(/import\.meta\.env\.(\w+)/g, (_m, k) => (k === "DEV" ? "false" : k === "PROD" ? "true" : k === "MODE" ? '"production"' : "undefined"));
      out = out.replace(/import\.meta\.env/g, "({})");
      if (p === tailwindConfig) {
        // Build-time CommonJS plugins aren't available in a browser preview.
        out = "const require = () => () => {};\n" + out;
      }
    }
    imports[PREFIX + p] = toDataUrl(rewrite(out, p));
  }

  external.add("react");
  const extList = "react,react-dom";
  for (const name of external) {
    const ver = name === "react" || name === "react-dom" ? reactVer : pkgVersion(deps, name);
    // Pin tslib: esm.sh can hang resolving the "^2" ranges that UI libraries request.
    const ext = name === "react" || name === "react-dom" ? "" : `?external=${extList}`;
    const url = `https://esm.sh/${name}${ver}`;
    imports[name] = url + ext;
    imports[name + "/"] = url + "/";
  }
  // esm.sh can hang resolving tslib's "^2.x" ranges requested by UI libraries; remap them to a pinned build.
  for (const range of ["2.0.0", "2.1.0", "2.3.0", "2.4.0", "2.6.0", "2.8.0"]) {
    for (const key of [`https://esm.sh/tslib@%5E${range}?target=es2022`, `https://esm.sh/tslib@^${range}?target=es2022`]) {
      imports[key] = "https://esm.sh/tslib@2.8.1?target=es2022";
    }
  }
  imports["react-dom"] = `https://esm.sh/react-dom${reactVer}`;
  imports["react-dom/"] = `https://esm.sh/react-dom${reactVer}/`;
  imports["react/jsx-runtime"] = `https://esm.sh/react${reactVer}/jsx-runtime`;
  if (external.has("react-router-dom")) {
    // BrowserRouter cannot navigate about:srcdoc in an opaque iframe.
    // Keep project routes inside the preview rather than navigating the workspace.
    const routerUrl = `https://esm.sh/react-router-dom${pkgVersion(deps, "react-router-dom")}?external=${extList}`;
    imports["react-router-dom"] = toDataUrl(
      `export * from ${JSON.stringify(routerUrl)};export { MemoryRouter as BrowserRouter } from ${JSON.stringify(routerUrl)};`,
    );
  }

  if (missing.length) {
    console.warn("Pellux compiler: missing files", missing);
  }

  const useTailwind = paths.has("tailwind.config.ts") || paths.has("tailwind.config.js") || /"tailwindcss"/.test(byPath.get("package.json") ?? "");
  const head =
    createPreviewBrowserCompat(options?.storage) +
    `<script type="importmap">${JSON.stringify({ imports }).replace(/</g, "\\u003c")}</script>` +
    (useTailwind ? `<script src="https://cdn.tailwindcss.com"></script>` : "");
  const setupTheme = tailwindConfig
    ? `const theme=await import(${JSON.stringify(PREFIX + tailwindConfig)});if(window.tailwind)window.tailwind.config=theme.default;`
    : "";
  const boot = `<script type="module">(async function(){${setupTheme}await import(${JSON.stringify(PREFIX + entry)});})().catch(function(e){parent.postMessage({type:"pellux-preview-error",message:"Preview: "+(e&&e.message||e)},"*")});</script>`;

  let html = index.replace(/<script[^>]+src=["'][^"']+\.(?:tsx|ts|jsx)["'][^>]*>\s*<\/script>/gi, "");
  if (scriptMatch) html = html.replace(scriptMatch[0], "");
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + head) : head + html;
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, boot + "</body>") : html + boot;
  if (missing.length) {
    html = html.replace(/<\/body>/i, `<script>parent.postMessage({type:"pellux-preview-error",message:${JSON.stringify("Missing files: " + missing.slice(0, 5).join(", "))}},"*")</script></body>`);
  }
  return { html };
}
