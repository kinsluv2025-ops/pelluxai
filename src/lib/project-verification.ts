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
