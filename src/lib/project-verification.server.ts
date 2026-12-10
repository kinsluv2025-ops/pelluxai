import { isCloudflareAccess } from './domain-health';
import { gradePublicFile, hasPublicMeta, verificationMetas, type PublicVerificationCheck } from './project-verification';
import { readCustomTags } from './project-custom-tags';

export async function probeVerification(base: string, files: { path: string; content: string }[], fetcher: typeof fetch = fetch): Promise<PublicVerificationCheck[]> {
  const checks: PublicVerificationCheck[] = [];
  const expected = verificationMetas(readCustomTags(files.find(f => f.path === 'index.html')?.content ?? '', 'verification'));
  const roots = files.filter(f => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.txt$/.test(f.path));
  async function read(url: string, limit: number) {
    const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'cache-control': 'no-cache' } });
    if (isCloudflareAccess(response.headers.get('location') ?? url)) throw new Error('Cloudflare Access blocks public visitors.');
    if (response.status >= 300 && response.status < 400) throw new Error('Public URL redirects; verify its final address and try again.');
    if (response.status !== 200) throw new Error(`Public URL returned HTTP ${response.status}.`);
    const reader = response.body?.getReader();
    let bytes = 0; let body = ''; const decoder = new TextDecoder();
    try {
      if (reader) while (true) {
        const part = await reader.read(); if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > limit) throw new Error('Response too large to confirm.');
        body += decoder.decode(part.value, { stream: true });
      }
      body += decoder.decode();
    } finally { await reader?.cancel(); }
    if (isCloudflareAccess(url, body)) throw new Error('Cloudflare Access blocks public visitors.');
    return { response, body };
  }
  const url = new URL('/', base).href;
  if (!expected.length) checks.push({ name: 'Verification meta tags', url, level: 'warn', detail: 'No saved verification meta tags. Save your HilltopAds tag first.' });
  else try {
    const { body } = await read(url, 2_000_000);
    for (const tag of expected) {
      const found = hasPublicMeta(body, tag);
      checks.push({ name: `Meta: ${tag.name}`, url, level: found ? 'ok' : 'fail', detail: found ? 'Saved name and content match the public page head.' : 'Saved meta tag is missing or different on the public page.' });
    }
  } catch (error) { checks.push({ name: 'Verification meta tags', url, level: 'fail', detail: error instanceof Error ? error.message : 'Public page unavailable.' }); }
  if (!roots.length) checks.push({ name: 'Verification files', url, level: 'warn', detail: 'No saved root .txt files. Upload and save a verification file first.' });
  for (const file of roots.slice(0, 20)) {
    const url = new URL(`/${file.path}`, base).href;
    try {
      const { response, body } = await read(url, 100_000);
      const level = gradePublicFile(response.status, response.headers.get('content-type') ?? '', body, file.content);
      checks.push({ name: file.path, url, level, detail: level === 'ok' ? 'Public text file matches the saved upload exactly.' : 'Public response is not the saved text file (content or type differs).' });
    } catch (error) { checks.push({ name: file.path, url, level: 'fail', detail: error instanceof Error ? error.message : 'Public file unavailable.' }); }
  }
  if (roots.length > 20) checks.push({ name: 'Additional files', url, level: 'warn', detail: 'Only the first 20 files were checked.' });
  return checks;
}
