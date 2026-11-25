import { resolveLocal } from "./browser-compiler";

type F = { path: string; content: string };
type Op = { type: string; path: string; content?: string; newPath?: string };

/** Project files as they will look after the build's operations are applied. */
export function mergeOperations(files: F[], ops: Op[]): F[] {
  const map = new Map(files.map((f) => [f.path, f.content]));
  for (const op of ops) {
    if (op.type === "DELETE_FILE") map.delete(op.path);
    else if (op.type === "RENAME_FILE" && op.newPath) {
      const c = map.get(op.path);
      map.delete(op.path);
      if (c !== undefined) map.set(op.newPath, c);
    } else if (typeof op.content === "string") map.set(op.path, op.content);
  }
  return [...map].map(([path, content]) => ({ path, content }));
}

const CODE = /\.(tsx?|jsx?|mjs)$/;
const IMPORT = /(?:\bimport\s*(?:[^'"()]*?\bfrom\s*)?|\bexport\s+[^'"()]*?\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\1/g;

/** Local imports that point at files which don't exist, checked only in files this build touched. */
export function findMissingImports(merged: F[], touched: Set<string>): string[] {
  const paths = new Set(merged.map((f) => f.path));
  const out: string[] = [];
  for (const f of merged) {
    if (!touched.has(f.path) || !CODE.test(f.path)) continue;
    for (const m of f.content.matchAll(IMPORT)) {
      const spec = m[2] ?? "";
      if (/\.(svg|png|jpe?g|gif|webp|ico|css|json)$/i.test(spec)) continue;
      if (resolveLocal(spec, f.path, paths) === undefined) out.push(`${f.path} imports "${spec}", but that file does not exist.`);
    }
  }
  return out.slice(0, 20);
}

/** Static sites: index.html must load its own scripts, and its onclick handlers must exist somewhere. */
export function findStaticPageIssues(merged: F[]): string[] {
  const html = merged.find((f) => f.path === "index.html")?.content;
  if (!html || merged.some((f) => f.path === "package.json")) return [];
  const out: string[] = [];
  const srcs = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map((m) => (m[1] ?? "").replace(/^\.?\//, ""));
  const paths = new Set(merged.map((f) => f.path));
  const rootJs = merged.filter((f) => /^[^/]+\.js$/.test(f.path) && !/(\.config|sw|service-worker)\.js$/.test(f.path));
  for (const f of rootJs) if (!srcs.includes(f.path)) out.push(`index.html never loads ${f.path}; add <script src="${f.path}"></script> before </body>.`);
  for (const s of srcs) if (!/^(https?:)?\/\//.test(s) && !s.startsWith("pellux-") && !paths.has(s)) out.push(`index.html loads "${s}", but that file does not exist.`);
  const js = merged.filter((f) => /\.js$/.test(f.path)).map((f) => f.content).join("\n") + html;
  const names = new Set([...html.matchAll(/\bon[a-z]+\s*=\s*["']\s*(?:event\.preventDefault\(\);\s*)?([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1] ?? ""));
  for (const n of names) {
    if (/^(event|window|document|location|alert|confirm|history|setTimeout)$/.test(n)) continue;
    if (!new RegExp(`function\\s+${n}\\b|\\b${n}\\s*=|\\b${n}\\s*:`).test(js)) out.push(`index.html calls ${n}(), but no script defines it.`);
  }
  return out.slice(0, 20);
}
