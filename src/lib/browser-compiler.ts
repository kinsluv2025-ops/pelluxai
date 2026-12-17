import { transform } from "sucrase";
import { createPreviewBrowserCompat } from "./preview-browser-compat";
import type { PreviewStorageSnapshot } from "./preview-storage";
import { GHD_PREVIEW_CLIENT } from "./ghd-preview-demo";
import { myndelyPreviewModules } from "./myndely-preview";
import { createVibeSavePreview } from "./vibesave-preview";
import { hasVibeSaveCloud } from "./vibesave-cloud";
import { NODE_BUILTINS, serverOnlyReplacement } from "./preview-server-stubs";
import { giftedhandsPreviewModules, giftedhandsServerFnSource } from "./giftedhands-preview";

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
  spec = spec.replace(/\?(url|raw|inline)$/, "");
  if (spec.startsWith("./") || spec.startsWith("../")) base = normalize(dirname(from) + "/" + spec);
  else if (spec.startsWith("/")) base = normalize(spec);
  else if (spec.startsWith("@/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith("~/")) base = "src/" + spec.slice(2);
  else if (spec.startsWith("@ui/")) base = "src/components/ui/" + spec.slice(4);
  else if (spec.startsWith("@components/")) base = "src/components/" + spec.slice(12);
  else if (spec.startsWith("@lib/")) base = "src/lib/" + spec.slice(5);
  else if (spec.startsWith("@hooks/")) base = "src/hooks/" + spec.slice(7);
  else if (spec.startsWith("@pages/")) base = "src/pages/" + spec.slice(7);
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

export const TANSTACK_START_SHIM = `
const msg = "This part needs the project's own server and is not available in the Pellux preview.";
const chain = (fn) => { const c = (...a) => fn(...a); c.inputValidator = () => c; c.validator = () => c; c.middleware = () => c; c.handler = () => chain(async () => { throw new Error(msg); }); c.client = () => c; c.server = () => c; return c; };
export const createServerFn = () => chain(async () => { throw new Error(msg); });
export const createMiddleware = () => chain(() => {});
export const createIsomorphicFn = () => { const c = () => undefined; c.client = (f) => { const g = (...a) => f(...a); g.server = () => g; return g; }; c.server = () => c; return c; };
export const createServerOnlyFn = () => () => { throw new Error(msg); };
export const createClientOnlyFn = (f) => f;
export const createStart = (f) => ({ getOptions: () => (f ? f() : {}) });
export const useServerFn = (f) => f;
export const getRouterInstance = () => { throw new Error(msg); };
export const createCsrfMiddleware = () => chain(() => {});
export const getRequest = () => { throw new Error(msg); };
export const getRequestHeader = () => undefined;
export const setResponseHeader = () => {};
export const json = (d, i) => new Response(JSON.stringify(d), i);
export default {};
`;
const toDataUrl = (code: string) => "data:text/javascript;charset=utf-8," + encodeURIComponent(code);

/** Compile a React/TS source project fully in the browser into a single runnable HTML page. */
export function compileProject(files: File[], options?: { storage?: PreviewStorageSnapshot; ghdDemo?: boolean; myndelyDemo?: boolean; giftedhandsDemo?: boolean; vibesaveDemo?: boolean; cloudOrigin?: string }): CompileResult {
  const cloudConnected = hasVibeSaveCloud(files);
  const vibesaveDemo = options?.vibesaveDemo && !cloudConnected;
  const giftedhandsDemo = options?.giftedhandsDemo === true;
  const virtualModules = options?.myndelyDemo ? myndelyPreviewModules() : giftedhandsDemo ? giftedhandsPreviewModules(files) : {};
  const paths = new Set(files.map((f) => f.path));
  // Preview-only helper modules have no saved file, so imports of them must still resolve.
  for (const p of Object.keys(virtualModules)) paths.add(p);
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const index = byPath.get("index.html") ?? '<!doctype html><html><head></head><body><div id="root"></div></body></html>';

  let deps: Record<string, string> = {};
  try {
    const pkg = JSON.parse(byPath.get("package.json") ?? "{}");
    deps = { ...(pkg.devDependencies ?? {}), ...(pkg.dependencies ?? {}) };
  } catch {
    /* ignore bad package.json */
  }

  // Prefer the project's own module script; external CDN scripts are never the app entry.
  const localScripts = [...index.matchAll(/<script[^>]+src=["']([^"']+\.(?:tsx|ts|jsx|js))["'][^>]*>\s*<\/script>/gi)]
    .map((m) => m[1] ?? "")
    .filter((src) => src && !/^(?:https?:)?\/\//i.test(src));
  const scriptSrc: string | undefined =
    localScripts.find((src) => /\.(?:tsx|ts|jsx)$/i.test(src)) ?? localScripts[0];
  const entryCandidates = [scriptSrc, "src/main.tsx", "src/main.jsx", "src/index.tsx", "src/index.jsx", "src/main.ts"];
  let entry: string | undefined;
  for (const c of entryCandidates) {
    if (!c) continue;
    const r = resolveLocal(c.startsWith(".") || c.startsWith("/") ? c : "/" + c, "", paths);
    if (r) { entry = r; break; }
  }
  if (!entry) {
    return { error: `Missing the app's starting file (${scriptSrc ?? "src/main.tsx"}). Import the full project as a ZIP including the src folder.` };
  }

  // Public browser config from .env (VITE_* only; server secrets are never read).
  const viteEnv: Record<string, string> = {};
  for (const line of (byPath.get(".env") ?? "").split(/\r?\n/)) {
    const m = line.match(/^\s*(VITE_\w+)\s*=\s*"?([^"\r\n]*)"?\s*$/);
    if (m?.[1]) viteEnv[m[1]] = m[2] ?? "";
  }
  if (cloudConnected && options?.cloudOrigin) {
    // Older saved adapters also need a public host: preview gateways reject project-account requests.
    viteEnv["VITE_PELLUX_CLOUD_ORIGIN"] = new URL(options.cloudOrigin).hostname.endsWith(".lovable.app") ? "https://pelluxai.com" : options.cloudOrigin;
  }
  const startProject = "@tanstack/react-start" in deps;
  const tailwindMajor = Number((deps["tailwindcss"] ?? "").match(/\d+/)?.[0] ?? 0);
  const reactVer = pkgVersion(deps, "react") || "@18";
  const tailwindConfig = ["tailwind.config.ts", "tailwind.config.js"].find((p) => paths.has(p));
  const external = new Set<string>();
  const imports: Record<string, string> = {};
  const missing: string[] = [];
  const visited = new Set<string>();
  const graph: Record<string, string[]> = {};

  const rewrite = (code: string, from: string) =>
    code.replace(
      /(\bimport\s*(?:[^'"()]*?\bfrom\s*)?|\bexport\s+[^'"()]*?\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\2/g,
      (all, head: string, q: string, spec: string) => {
        if (/\.(svg|png|jpe?g|gif|webp|ico|avif|mp3|mp4|webm|woff2?|asset\.json)(\?\w+)?$/i.test(spec) && (spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("/"))) {
          // Imported media can be inline data or an HTTPS asset transferred to this project.
          const media = resolveLocal(spec, from, paths);
          const stored = media ? byPath.get(media) : undefined;
          if (spec.endsWith(".asset.json") && stored) {
            try {
              const pointer = JSON.parse(stored);
              if (typeof pointer.url === "string" && /^(https:\/\/|\/__l5e\/assets-v1\/)/.test(pointer.url)) {
                return `${head}${q}${toDataUrl(`export default ${JSON.stringify(pointer)};`)}${q}`;
              }
            } catch { /* Invalid pointers must not break the whole app. */ }
          }
          if (stored && /^(data:|https:\/\/)/.test(stored)) return `${head}${q}${toDataUrl(`export default ${JSON.stringify(stored)};`)}${q}`;
          return `${head}${q}data:text/javascript,export%20default%20%22%22${q}`;
        }
        if (/\.css\?url$/.test(spec)) {
          // A stylesheet address has no file to point at in the preview: apply the styles directly and hand back an empty address.
          const sheet = resolveLocal(spec, from, paths);
          if (sheet) {
            queue.push(sheet);
            (graph[from] ??= []).push(sheet);
            return `${head}${q}${toDataUrl(`import ${JSON.stringify(PREFIX + sheet)};export default "";`)}${q}`;
          }
        }
        const local = resolveLocal(spec, from, paths);
        if (local === undefined) {
          if (/\.(svg|png|jpe?g|gif|webp|ico)$/i.test(spec)) return `${head}${q}data:text/javascript,export%20default%20%22%22${q}`;
          missing.push(`${spec} (from ${from})`);
          return `${head}${q}data:text/javascript,export default {}${q}`;
        }
        if (local === null) {
          external.add(pkgName(spec as string));
          return all;
        }
        queue.push(local as string);
        (graph[from] ??= []).push(local as string);
        return `${head}${q}${PREFIX}${local}${q}`;
      },
    );

  // Plain CSS must stay a normal stylesheet: browsers ignore type="text/tailwindcss" when Tailwind isn't loaded.
  const queue: string[] = tailwindConfig ? [entry, tailwindConfig] : [entry];
  while (queue.length) {
    const p = queue.pop();
    if (p === undefined) continue;
    if (visited.has(p)) continue;
    visited.add(p);
    let src = virtualModules[p] ?? (options?.ghdDemo && p === "src/integrations/supabase/client.ts" ? GHD_PREVIEW_CLIENT : byPath.get(p) ?? "");
    if (startProject && !(p in virtualModules)) {
      // A real build strips server-only code from the browser bundle; do the same so server packages never load here.
      // The Giftedhands editor preview answers server requests from labelled sample data instead of failing.
      src = (giftedhandsDemo ? giftedhandsServerFnSource(p, src) : null) ?? serverOnlyReplacement(p, src) ?? src;
    }
    if (vibesaveDemo && p === "src/components/SignupPage.tsx") {
      src = src
        .replace(/\{\/\* Header \*\/\}[\s\S]*?(?=<div className="bg-zinc-900)/, "")
        .replace(/\{\/\* Backend status banner \*\/\}[\s\S]*?(?=<form\s)/, "")
        .replace("Sign in to access your downloads", "Preview only — temporary accounts; no real downloads")
        .replace("Join to download unlimited videos", "Preview only — no real account will be created")
        .replace("Secure authentication with JWT + SQLite", "Demo only — no credentials are sent or saved");
    }
    if (vibesaveDemo && p === "src/App.tsx") {
      src = src.replace("Video ready to download!", "Sample preview ready — real downloads need the VibeSave server")
        .replace(">ONLINE<", ">DEMO ONLY<")
        .replace("Real backend data via SQLite + JWT auth", "Temporary preview activity only")
        .replace("You have downloaded", "You have previewed")
        .replace("total downloads", "sample requests")
        .replace("const downloadVideo = () => {", "const downloadVideo = () => { setSuccessMessage(\"Real downloads require VibeSave's server.\"); return;");
    }
    let out: string;
    if (p.endsWith(".css")) {
      // A Tailwind dependency doesn't make every stylesheet Tailwind source.
      // Keep ordinary CSS browser-readable even if the CDN engine cannot load.
      const cssIsTailwind = /@(?:tailwind|theme|apply|utility|variant|custom-variant|config|plugin)\b|@import\s+["']tailwindcss(?:[\/"'])/.test(src);
      const css = src
        .replace(/@tailwind[^;]*;/g, "")
        .replace(/@import\s+["']tailwindcss[^;]*;/g, "")
        .replace(/@source[^;]*;/g, "")
        // Package CSS imports (e.g. animation helpers) can't be resolved inside the preview.
        .replace(/@import\s+["'](?![./]|https?:)[^"']+["'][^;]*;/g, "");
      // Remote @imports (e.g. Google Fonts) break the in-browser Tailwind engine, so they load as a plain stylesheet instead.
      const remote: string[] = [];
      const local = css.replace(/@import\s+(?:url\(\s*)?["']?(https?:[^"')\s]+)["']?\s*\)?[^;]*;/g, (_m, url: string) => {
        remote.push(url);
        return "";
      });
      const remoteCss = remote.map((u) => `@import url(${JSON.stringify(u)});`).join("");
      out =
        (remoteCss ? `const r=document.createElement("style");r.textContent=${JSON.stringify(remoteCss)};document.head.appendChild(r);` : "") +
        `const s=document.createElement("style");${cssIsTailwind ? 's.setAttribute("type","text/tailwindcss");' : ""}s.textContent=${JSON.stringify(local)};document.head.appendChild(s);export default {};`;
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
      const envValue = (k: string) => (k === "DEV" ? "false" : k === "PROD" ? "true" : k === "MODE" ? '"production"' : k in viteEnv ? JSON.stringify(viteEnv[k]) : "undefined");
      out = out.replace(/import\.meta\.env\.(\w+)/g, (_m, k) => envValue(k));
      out = out.replace(/import\.meta\.env\[\s*["'](\w+)["']\s*\]/g, (_m, k) => envValue(k));
      out = out.replace(/import\.meta\.env/g, JSON.stringify({ ...viteEnv, DEV: false, PROD: true, MODE: "production" }));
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
    if (name.startsWith("node:") || (NODE_BUILTINS.has(name) && !(name in deps))) {
      // Node built-ins (pulled in by server-only files) load esm.sh's browser polyfills instead of failing the whole preview.
      imports[name] = `https://esm.sh/node/${name.replace(/^node:/, "")}.mjs`;
      continue;
    }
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
  if (external.has("@tanstack/react-start")) {
    // Server functions need the project's own server; in the preview they fail with a clear message instead of crashing the page.
    imports["@tanstack/react-start"] = toDataUrl(TANSTACK_START_SHIM);
    imports["@tanstack/react-start/server"] = toDataUrl(TANSTACK_START_SHIM);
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

  if (external.has("@tanstack/react-router")) {
    // Browser history can't run in an opaque srcdoc frame, and exact pins may not exist on esm.sh: use a caret range and in-frame memory history.
    const ver = pkgVersion(deps, "@tanstack/react-router").replace("@", "@^") || "@^1";
    const url = `https://esm.sh/@tanstack/react-router${ver}?external=${extList}`;
    imports["@tanstack/react-router"] = toDataUrl(
      `import * as R from ${JSON.stringify(url)};export * from ${JSON.stringify(url)};` +
        `export function createRouter(o){return R.createRouter({history:R.createMemoryHistory({initialEntries:["/"]}),...o});}` +
        // The preview document already has its own html/body; a page shell rendered inside the app root makes React
        // take over <body> and freeze on the first text selection (typing in any field), so the shell is left out here.
        `const noShell=(o)=>{if(!o||!o.shellComponent)return o;const {shellComponent:_s,...rest}=o;return rest;};` +
        `export function createRootRoute(o){return R.createRootRoute(noShell(o));}` +
        `export function createRootRouteWithContext(){const make=R.createRootRouteWithContext();return (o)=>make(noShell(o));}`,
    );
  }

  if (external.has("react-helmet-async")) {
    // esm.sh serves this package with root-relative imports that break inside the preview frame; use a pass-through shim.
    imports["react-helmet-async"] = toDataUrl(
      `import { Fragment, createElement, useEffect } from "react";` +
        `export const HelmetProvider = ({ children }) => createElement(Fragment, null, children);` +
        `export const Helmet = ({ title, children }) => { useEffect(() => { let t = title; if (!t) { const arr = Array.isArray(children) ? children : [children]; const el = arr.find((c) => c && c.type === "title"); if (el) t = [].concat(el.props.children).join(""); } if (t) document.title = t; }); return null; };` +
        `export class HelmetData { constructor() { this.context = {}; } }` +
        `export default Helmet;`,
    );
  }

  if (missing.length) {
    console.warn("Pellux compiler: missing files", missing);
  }

  const useTailwind = paths.has("tailwind.config.ts") || paths.has("tailwind.config.js") || /"tailwindcss"/.test(byPath.get("package.json") ?? "");
  const head =
    createPreviewBrowserCompat(options?.storage) +
    (vibesaveDemo ? createVibeSavePreview() : "") +
    `<script>window.process=window.process||{env:{NODE_ENV:"production"}};</script>` +
    `<script type="importmap">${JSON.stringify({ imports }).replace(/</g, "\\u003c")}</script>` +
    (useTailwind
      ? tailwindMajor >= 4
        ? `<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>`
        : `<script src="https://cdn.tailwindcss.com"></script>`
      : "");
  const setupTheme = tailwindConfig
    ? `const theme=await import(${JSON.stringify(PREFIX + tailwindConfig)});if(window.tailwind)window.tailwind.config=theme.default;`
    : "";
  for (const v of visited) graph[v] ??= [];
  const boot = `<script type="module">(async function(){${setupTheme}await import(${JSON.stringify(PREFIX + entry)});})().catch(async function(e){var m=(e&&e.message)||String(e);var g=${JSON.stringify(graph)};var P=${JSON.stringify(PREFIX)};var bad={};async function ok(f){if(f in bad)return !bad[f];try{await import(P+f);bad[f]=false}catch(x){bad[f]=true}return !bad[f]}var where="";try{for(var f in g){if(await ok(f))continue;var deps=g[f]||[],clean=true;for(var i=0;i<deps.length;i++){if(!(await ok(deps[i]))){clean=false;break}}if(clean){where=f;break}}}catch(_){}parent.postMessage({type:"pellux-preview-error",message:"Preview: "+m+(where?" (in "+where+")":"")},"*")});</script>`;

  let html = index.replace(/<script[^>]+src=["'][^"']+\.(?:tsx|ts|jsx)["'][^>]*>\s*<\/script>/gi, "");
  if (scriptSrc) {
    const esc = scriptSrc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    html = html.replace(new RegExp(`<script[^>]+src=["']${esc}["'][^>]*>\\s*<\\/script>`, "i"), "");
  }
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + head) : head + html;
  html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, boot + "</body>") : html + boot;
  if (missing.length) {
    html = html.replace(/<\/body>/i, `<script>parent.postMessage({type:"pellux-preview-error",message:${JSON.stringify("Missing files: " + missing.slice(0, 5).join(", "))}},"*")</script></body>`);
  }
  return { html };
}
