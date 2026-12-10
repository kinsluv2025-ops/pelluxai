const MARK = 'pellux-custom-';
export type TagSection = 'verification' | 'ads';
function blockPattern(section: TagSection) {
  return new RegExp(`<!-- ${MARK}${section}:start -->[\\s\\S]*?<!-- ${MARK}${section}:end -->`, 'g');
}
export function readCustomTags(html: string, section: TagSection): string {
  const block = html.match(blockPattern(section))?.[0];
  if (block) return block.replace(/<!--[^]*?-->/g, '').replace(/<template\s+data-consent-purpose=["']advertising["']\s*>([\s\S]*)<\/template>/i, '$1').trim();
  if (section === 'ads') return '';
  return (html.match(/<meta\b[^>]*>/gi) ?? []).filter(tag => /name\s*=\s*["'](?:[a-f0-9]{32,64}|google-site-verification|msvalidate\.01|facebook-domain-verification)["']/i.test(tag)).join('\n');
}
export function updateCustomTags(html: string, section: TagSection, content: string): string {
  const code = content.trim();
  if (code.length > 100_000) throw new Error('Keep code under 100,000 characters.');
  if (section === 'verification' && code.replace(/<meta\b[^>]*>/gi, '').trim()) throw new Error('Paste only verification meta tags.');
  if (section === 'ads' && /<\/?(?:html|head|body)\b/i.test(code)) throw new Error('Paste the ad snippet only, not a full page.');
  const end = section === 'verification' ? '</head>' : '</body>';
  if (!new RegExp(end, 'i').test(html)) throw new Error(`Your home page needs ${end} before code can be added.`);
  let cleaned = html.replace(blockPattern(section), '');
  if (section === 'verification') {
    const previous = readCustomTags(html, section);
    for (const tag of previous.split('\n').filter(Boolean)) cleaned = cleaned.replace(tag, '');
  }
  const gated = section === 'ads' && /<meta\s+name=["']vibesave-consent["']\s+content=["']1["']/i.test(html);
  const snippet = gated ? `<template data-consent-purpose="advertising">${code}</template>` : code;
  const block = code ? `<!-- ${MARK}${section}:start -->\n${snippet}\n<!-- ${MARK}${section}:end -->\n` : '';
  return cleaned.replace(new RegExp(end, 'i'), match => block + match);
}
export function validateRootTextFile(name: string, content: string): void {
  if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.txt$/.test(name)) throw new Error('Choose a root .txt file such as ads.txt.');
  if (new TextEncoder().encode(content).length > 100_000) throw new Error('Text files must be 100 KB or smaller.');
  if (content.includes('\0')) throw new Error('Choose a plain text file.');
}
