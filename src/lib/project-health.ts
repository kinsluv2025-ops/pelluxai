// Client-safe checks that inspect a project's files for SEO, storage and security health.
import { hasVibeSaveCloud } from "./vibesave-cloud";
export type HealthFile = { path: string; content: string };
export type Check = { id: string; label: string; ok: boolean; detail?: string };

const SITE = "https://pelluxai.com";

export function seoChecks(files: HealthFile[]): Check[] {
  const has = (p: string) => files.some((f) => f.path === p || f.path === `public/${p}`);
  const html = files.find((f) => f.path === "index.html")?.content ?? "";
  const meta = (re: RegExp) => re.test(html);
  return [
    { id: "title", label: "Page title", ok: /<title>[^<]{3,}<\/title>/i.test(html) },
    { id: "description", label: "Meta description", ok: meta(/<meta[^>]+name=["']description["']/i) },
    { id: "viewport", label: "Mobile viewport", ok: meta(/<meta[^>]+name=["']viewport["']/i) },
    { id: "lang", label: "Language attribute", ok: /<html[^>]+lang=/i.test(html) },
    { id: "og", label: "Social share tags (og:title)", ok: meta(/property=["']og:title["']/i) },
    { id: "robots", label: "robots.txt", ok: has("robots.txt") },
    { id: "sitemap", label: "sitemap.xml", ok: has("sitemap.xml") },
    { id: "llms", label: "llms.txt (AI search)", ok: has("llms.txt") },
  ];
}

export function seoFixes(files: HealthFile[], name: string, description: string, slug: string | null): HealthFile[] {
  const url = slug ? `${SITE}/p/${slug}` : SITE;
  const desc = (description || `${name} — built with Pellux AI`).slice(0, 155).replace(/"/g, "&quot;");
  const esc = name.replace(/</g, "");
  const out: HealthFile[] = [];
  const checks = Object.fromEntries(seoChecks(files).map((c) => [c.id, c.ok]));
  let html = files.find((f) => f.path === "index.html")?.content;
  if (html !== undefined) {
    const add: string[] = [];
    if (!checks["title"]) html = /<title>.*?<\/title>/is.test(html) ? html.replace(/<title>.*?<\/title>/is, `<title>${esc}</title>`) : (add.push(`<title>${esc}</title>`), html);
    if (!checks["description"]) add.push(`<meta name="description" content="${desc}" />`);
    if (!checks["viewport"]) add.push(`<meta name="viewport" content="width=device-width, initial-scale=1" />`);
    if (!checks["og"]) add.push(`<meta property="og:title" content="${esc}" />`, `<meta property="og:description" content="${desc}" />`, `<meta property="og:type" content="website" />`);
    if (add.length) html = /<head[^>]*>/i.test(html) ? html.replace(/<head([^>]*)>/i, `<head$1>\n    ${add.join("\n    ")}`) : `<head>${add.join("")}</head>${html}`;
    if (!checks["lang"]) html = html.replace(/<html(?![^>]*lang=)([^>]*)>/i, `<html lang="en"$1>`);
    out.push({ path: "index.html", content: html });
  }
  if (!checks["robots"]) out.push({ path: "robots.txt", content: `User-agent: *\nAllow: /\n\nSitemap: ${url}/sitemap.xml\n` });
  if (!checks["sitemap"]) out.push({ path: "sitemap.xml", content: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url}</loc></url>\n</urlset>\n` });
  if (!checks["llms"]) out.push({ path: "llms.txt", content: `# ${esc}\n\n> ${desc}\n\n- [Home](${url})\n` });
  return out;
}

const SECRET_RULES: { id: string; label: string; re: RegExp; severity: "high" | "medium" | "low"; explain: string }[] = [
  { id: "stripe", label: "Stripe secret key", re: /sk_(live|test)_[A-Za-z0-9]{10,}/, severity: "high", explain: "A Stripe secret key is written in the code. Anyone who opens your app can copy it and take payments or refunds from your account. Move it to a server-side secret and rotate the key in Stripe." },
  { id: "openai", label: "OpenAI key", re: /sk-(proj-)?[A-Za-z0-9_-]{20,}/, severity: "high", explain: "An OpenAI key is visible in the code. Visitors can copy it and run up charges on your account. Keep it on the server and rotate it." },
  { id: "pk", label: "Private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, severity: "high", explain: "A private key is stored in the project files. Anyone with the files can impersonate your service. Remove it and keep it as a server secret." },
  { id: "aws", label: "AWS access key", re: /AKIA[0-9A-Z]{16}/, severity: "high", explain: "An AWS access key is in the code. It can be used to access your cloud account. Remove it, rotate it in AWS, and load it from a server secret." },
  { id: "service", label: "Service-role key mention", re: /service_role/i, severity: "high", explain: "The code mentions the database admin (service role) key. If this key reaches the browser, anyone can read and change every row in your database. Only use it on the server." },
  { id: "eval", label: "eval() / new Function()", re: /\beval\(|new Function\(/, severity: "medium", explain: "The code runs text as code. If that text ever comes from a user, they can run anything in your visitors' browsers. Replace it with normal code." },
  { id: "html", label: "Raw HTML injection", re: /dangerouslySetInnerHTML|\.innerHTML\s*=/, severity: "medium", explain: "HTML is inserted into the page directly. If it contains user text, attackers can inject scripts (XSS). Show text safely or clean the HTML first." },
  { id: "http", label: "Insecure http:// link", re: /^(?!.*xmlns)(?!.*DOCTYPE).*["']http:\/\/(?!localhost|127\.|www\.w3\.org|www\.sitemaps\.org)/, severity: "low", explain: "A link uses http:// instead of https://. Browsers may block it and the data isn't encrypted. Switch it to https://." },
];

/** Hides key material so scan results never show a full secret on screen. */
function maskSecrets(text: string) {
  return SECRET_RULES.filter((r) => r.severity === "high" && r.id !== "service").reduce(
    (t, r) => t.replace(new RegExp(r.re.source, "g"), (m) => `${m.slice(0, 6)}••••••`),
    text,
  );
}

export type SecurityIssue = { path: string; line: number; label: string; severity: "high" | "medium" | "low"; explain: string; excerpt: string };

/** True when an innerHTML assignment provably inserts only fixed or sanitized markup. */
export function isSafeHtmlAssignment(lines: string[], i: number): boolean {
  const m = /\.innerHTML\s*=\s*(.*)$/.exec(lines[i] ?? "");
  if (!m) return false;
  const v = (m[1] ?? "").trim();
  if (/^(sanitizeHTML|DOMPurify\.sanitize)\(/.test(v)) return true;
  const q = v[0];
  if (q === "'" || q === '"') {
    const end = v.indexOf(q, 1);
    // A whole single-line literal with nothing joined onto it.
    return end > 0 && /^;?\s*(\/\/.*)?$/.test(v.slice(end + 1)) && !v.slice(1, end).includes("\\");
  }
  if (q === "`") {
    let body = v.slice(1);
    for (let j = i + 1; !body.includes("`") && j < Math.min(lines.length, i + 300); j++) body += "\n" + lines[j];
    const end = body.indexOf("`");
    return end >= 0 && !body.slice(0, end).includes("${");
  }
  return false;
}

/** Database scripts and server-only files never reach the browser, so naming the admin role there is expected. */
export function isServerOnlyPath(path: string): boolean {
  return /\.sql$/i.test(path) || /\.server\.[cm]?[jt]sx?$/.test(path) || path.startsWith("supabase/functions/");
}

/** Reading the admin key's name from the server environment exposes nothing: browsers have no such value. */
const SERVER_ENV_READ = /process\.env(?:\.[A-Z0-9_]+|\[["'][A-Z0-9_]+["']\])|Deno\.env\.get\(["'][A-Z0-9_]+["']\)/g;
export function isServerEnvRead(text: string): boolean {
  const rest = text.replace(SERVER_ENV_READ, "");
  return rest !== text && !/service_role/i.test(rest);
}

export function securityScan(files: HealthFile[], deep = false): SecurityIssue[] {
  const rules = deep ? SECRET_RULES : SECRET_RULES.filter((r) => r.severity === "high");
  const issues: SecurityIssue[] = [];
  for (const f of files) {
    if (f.path.endsWith(".lock") || f.path.includes("node_modules/")) continue;
    const lines = f.content.split("\n");
    const serverOnly = isServerOnlyPath(f.path);
    lines.forEach((text, i) => {
      for (const r of rules)
        if (r.re.test(text) && !(r.id === "service" && (serverOnly || isServerEnvRead(text))) && !(r.id === "html" && isSafeHtmlAssignment(lines, i)))
          issues.push({ path: f.path, line: i + 1, label: r.label, severity: r.severity, explain: r.explain, excerpt: maskSecrets(text.trim()).slice(0, 160) });
    });
  }
  return issues;
}

export function storageStats(files: HealthFile[]) {
  const sized = files.map((f) => ({ path: f.path, bytes: new TextEncoder().encode(f.content).length }));
  const total = sized.reduce((s, f) => s + f.bytes, 0);
  const byType: Record<string, number> = {};
  for (const f of sized) {
    const ext = f.path.includes(".") ? f.path.split(".").pop()!.toLowerCase() : "other";
    byType[ext] = (byType[ext] ?? 0) + f.bytes;
  }
  return { count: files.length, total, largest: [...sized].sort((a, b) => b.bytes - a.bytes).slice(0, 5), byType };
}

export function databaseInfo(files: HealthFile[]) {
  const all = files.map((f) => f.content).join("\n");
  const sharedCloud = hasVibeSaveCloud(files);
  return {
    usesSupabase: /@supabase\/supabase-js|createClient\(/.test(all),
    usesPelluxAuth: sharedCloud || /PelluxAuth|pellux-auth\.js/.test(all),
    migrations: files.filter((f) => /\.sql$/i.test(f.path) && !f.path.includes("node_modules/")).length,
    functions: new Set(files.filter((f) => f.path.startsWith("supabase/functions/")).map((f) => f.path.split("/")[2])).size,
    tables: [...new Set([...all.matchAll(/\.from\(["']([a-z_][a-z0-9_]*)["']\)/gi)].flatMap((m) => m[1] ? [m[1]] : []).concat(sharedCloud ? ["vibesave_profiles", "vibesave_downloads"] : []))].slice(0, 30),
  };
}

export function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;
}
