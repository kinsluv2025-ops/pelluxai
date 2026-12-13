import { isCloudflareAccess } from './domain-health';
import { gradePublicFile, hasPublicMeta, manifestHref, manifestProblems, sandboxBlocksInstall, serviceWorkerPath, verificationMetas, type PublicVerificationCheck } from './project-verification';
import { readCustomTags } from './project-custom-tags';

export async function probeVerification(base: string, files: { path: string; content: string }[], fetcher: typeof fetch = fetch): Promise<PublicVerificationCheck[]> {
  const checks: PublicVerificationCheck[] = [];
  const expected = verificationMetas(readCustomTags(files.find(f => f.path === 'index.html')?.content ?? '', 'verification'));
  const roots = files.filter(f => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.txt$/.test(f.path));
  const read = makeReader(fetcher);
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

type Reader = (url: string, limit: number) => Promise<{ response: Response; body: string }>;
export async function probeInstall(base: string, files: { path: string; content: string }[], fetcher: typeof fetch = fetch): Promise<PublicVerificationCheck[]> {
  const read = makeReader(fetcher);
  const out: PublicVerificationCheck[] = [];
  const page = new URL('/', base).href;
  const fail = (name: string, url: string, error: unknown) => out.push({ name, url, level: 'fail', detail: error instanceof Error ? error.message : 'Unavailable.' });
  let html = '';
  try {
    const { response, body } = await read(page, 2_000_000); html = body;
    const blocked = sandboxBlocksInstall(response.headers.get('content-security-policy') ?? '');
    out.push({ name: 'Install: page identity', url: page, level: blocked ? 'fail' : 'ok', detail: blocked ? 'Page is isolated (sandbox without allow-same-origin), so Chrome cannot read the app details. Deploy the updated Cloudflare Worker.' : 'Chrome can read the app details from this page.' });
  } catch (e) { fail('Install: page identity', page, e); return out; }
  const href = manifestHref(html);
  if (!href) { out.push({ name: 'Install: manifest', url: page, level: 'fail', detail: 'The page has no manifest link.' }); return out; }
  const origin = new URL(page).origin;
  const sameSite = (u: string) => { try { return new URL(u).origin === origin; } catch { return false; } };
  const murl = new URL(href, page).href;
  if (!sameSite(murl)) { out.push({ name: 'Install: manifest', url: murl, level: 'fail', detail: 'The manifest must be on the same site as the page.' }); return out; }
  try {
    const { response, body } = await read(murl, 100_000);
    const { problems, icons } = manifestProblems(body);
    const typed = /json/i.test(response.headers.get('content-type') ?? '');
    if (!typed) problems.push('wrong content type');
    out.push({ name: 'Install: manifest', url: murl, level: problems.length ? 'fail' : 'ok', detail: problems.length ? 'Manifest problems: ' + problems.join(', ') + '.' : 'Name, start address, display mode and icon sizes are correct.' });
    for (const src of icons) {
      const iurl = new URL(src, murl).href;
      if (!sameSite(iurl)) { out.push({ name: 'Install: icon', url: iurl, level: 'fail', detail: 'Icons must be on the same site as the page.' }); continue; }
      try {
        const r = await read(iurl, 2_000_000);
        const ok = /^image\//i.test(r.response.headers.get('content-type') ?? '');
        out.push({ name: 'Install: icon', url: iurl, level: ok ? 'ok' : 'fail', detail: ok ? 'Icon image loads.' : 'Icon address does not return an image.' });
      } catch (e) { fail('Install: icon', iurl, e); }
    }
  } catch (e) { fail('Install: manifest', murl, e); }
  const sw = serviceWorkerPath(files);
  if (!sw) out.push({ name: 'Install: service worker', url: page, level: 'ok', detail: 'None used. Chrome does not need one to install the app.' });
  else {
    const surl = new URL(sw, page).href;
    if (!sameSite(surl)) out.push({ name: 'Install: service worker', url: surl, level: 'fail', detail: 'The service worker must be on the same site as the page.' });
    else try {
      const r = await read(surl, 2_000_000);
      const ok = /javascript/i.test(r.response.headers.get('content-type') ?? '');
      out.push({ name: 'Install: service worker', url: surl, level: ok ? 'ok' : 'fail', detail: ok ? 'Service worker script loads.' : 'Service worker address does not return JavaScript.' });
    } catch (e) { fail('Install: service worker', surl, e); }
  }
  return out;
}

function makeReader(fetcher: typeof fetch): Reader {
  return async function read(url: string, limit: number) {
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
  };
}
