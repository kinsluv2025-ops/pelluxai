type ProjectFile = { path: string; content: string };

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i;

/** Resolves a reference from index.html (at the project root) to a project file path. */
function resolveRef(ref: string): string | null {
  const clean = ref.trim().split(/[?#]/)[0] ?? "";
  if (!clean || EXTERNAL.test(clean)) return null;
  const out: string[] = [];
  for (const seg of clean.replace(/^\/+/, "").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return out.length ? out.join("/") : null;
}

const attr = (tag: string, name: string) =>
  tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((v) => v !== undefined) ?? null;

/**
 * Inlines a static project's own CSS, JS and SVG files into index.html.
 * Previews and published pages render index.html alone, so relative links like
 * <script src="app.js"> would otherwise point at the host site and never load.
 */
export function inlineLocalAssets(html: string, files: ProjectFile[]): string {
  const byPath = new Map(files.map((f) => [f.path.replace(/^\.?\//, ""), f.content]));
  const lookup = (ref: string | null) => {
    const p = ref ? resolveRef(ref) : null;
    return p ? byPath.get(p) ?? null : null;
  };

  let out = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const css = lookup(attr(tag, "href"));
    if (css === null) return tag;
    const media = attr(tag, "media")?.replace(/[&"<>']/g, (c) => `&#${c.charCodeAt(0)};`);
    return `<style${media ? ` media="${media}"` : ""}>\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>`;
  });

  const deferredScripts: string[] = [];
  out = out.replace(/<script\b([^>]*)>\s*<\/script>/gi, (tag, attrs: string) => {
    const src = attr(tag, "src");
    if (!src || /\.(tsx|ts|jsx)$/i.test((src.split(/[?#]/)[0] ?? ""))) return tag;
    const js = lookup(src);
    if (js === null) return tag;
    const rest = attrs.replace(/\s(?:src|defer|async|integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "");
    // Preserve classic-script global scope and ordering; a callback would hide
    // handlers from HTML and make nested DOMContentLoaded listeners miss startup.
    const deferred = /\s(defer|async)\b/i.test(attrs) && !/type\s*=\s*["']?module/i.test(attrs);
    const body = js.replace(/<\/script/gi, "<\\/script");
    const script = `<script${rest}>\n${body}\n</script>`;
    if (deferred) { deferredScripts.push(script); return ""; }
    return script;
  });

  if (deferredScripts.length) {
    const scripts = deferredScripts.join("\n");
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, () => `${scripts}\n</body>`) : `${out}\n${scripts}`;
  }

  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = attr(tag, "src");
    if (!src || !/\.svg$/i.test((src.split(/[?#]/)[0] ?? ""))) return tag;
    const svg = lookup(src);
    if (svg === null) return tag;
    return tag.replace(src, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  });

  return out;
}
