export type PublicVerificationCheck = { name: string; url: string; level: 'ok' | 'warn' | 'fail'; detail: string };
export function verificationMetas(html: string): { name: string; content: string }[] {
  const clean = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  return (clean.match(/<meta\b[^>]*>/gi) ?? []).flatMap(tag => {
    const attributes: Record<string, string> = {};
    for (const match of tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      if (match[1]) attributes[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? '').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    }
    return attributes['name'] ? [{ name: attributes['name'], content: attributes['content'] ?? '' }] : [];
  });
}
export function hasPublicMeta(html: string, expected: { name: string; content: string }): boolean {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
  return verificationMetas(head).some(tag => tag.name === expected.name && tag.content === expected.content);
}
export function gradePublicFile(status: number, type: string, body: string, expected: string): 'ok' | 'fail' {
  return status === 200 && /^text\/plain(?:;|$)/i.test(type) && body === expected ? 'ok' : 'fail';
}
export function sandboxBlocksInstall(csp: string): boolean {
  return csp.split(';').some(part => /^\s*sandbox\b/i.test(part) && !/\ballow-same-origin\b/i.test(part));
}
export function manifestHref(html: string): string | null {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
  for (const tag of head.match(/<link\b[^>]*>/gi) ?? []) {
    if (/\brel\s*=\s*["']?manifest\b/i.test(tag)) return tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(Boolean) ?? null;
  }
  return null;
}
export function manifestProblems(text: string): { problems: string[]; icons: string[] } {
  let data: Record<string, unknown>;
  try { data = JSON.parse(text); } catch { return { problems: ['Manifest is not valid JSON.'], icons: [] }; }
  const problems: string[] = [];
  if (typeof data['name'] !== 'string' && typeof data['short_name'] !== 'string') problems.push('missing name');
  if (typeof data['start_url'] !== 'string') problems.push('missing start_url');
  if (!['standalone', 'fullscreen', 'minimal-ui'].includes(String(data['display']))) problems.push('display must be standalone');
  const list = Array.isArray(data['icons']) ? data['icons'] as { src?: unknown; sizes?: unknown }[] : [];
  const sizes = list.map(i => String(i.sizes ?? ''));
  if (!sizes.some(s => /\b192x192\b/.test(s))) problems.push('no 192×192 icon');
  if (!sizes.some(s => /\b512x512\b/.test(s))) problems.push('no 512×512 icon');
  return { problems, icons: list.map(i => i.src).filter((s): s is string => typeof s === 'string').slice(0, 6) };
}
export function serviceWorkerPath(files: { path: string; content: string }[]): string | null {
  for (const f of files) {
    const m = f.content.match(/serviceWorker\s*\.\s*register\(\s*["'`]([^"'`]+)["'`]/);
    if (m?.[1]) return m[1];
  }
  return null;
}
