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
