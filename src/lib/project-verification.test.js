import { describe, expect, it } from 'vitest';
import { gradePublicFile, hasPublicMeta } from './project-verification';
import { probeVerification } from './project-verification.server';
const name = '20ada9fb628e09c035758bc1b33d7e27d322eb20';
const meta = `<meta name="${name}" content="${name}">`;
const html = `<html><head>${meta}</head><body>VibeSave</body></html>`;
describe('live HilltopAds verification', () => {
  it('confirms the saved tag despite attribute ordering and quotes', () => {
    expect(hasPublicMeta(`<head><meta content='${name}' name='${name}' /></head>`, { name, content: name })).toBe(true);
  });
  it('rejects a different meta content', () => expect(hasPublicMeta(html, { name, content: 'wrong' })).toBe(false));
  it('does not count commented or body-only tags', () => {
    expect(hasPublicMeta(`<head><!--${meta}--></head><body>${meta}</body>`, { name, content: name })).toBe(false);
  });
  it('requires publicly served plain text with matching content', () => {
    expect(gradePublicFile(200, 'text/plain; charset=utf-8', 'verified', 'verified')).toBe('ok');
    expect(gradePublicFile(200, 'text/html', html, 'verified')).toBe('fail');
    expect(gradePublicFile(404, 'text/plain', 'verified', 'verified')).toBe('fail');
    expect(gradePublicFile(200, 'text/plain', 'old', 'verified')).toBe('fail');
  });
  it('checks the public root and uploaded file without credentials', async () => {
    const urls = [];
    const result = await probeVerification('https://vibesave.xyz/', [{ path: 'index.html', content: html }, { path: '20ada9fb628e09c03575.txt', content: 'verified' }], async (url, options) => {
      urls.push(url);
      expect(options.redirect).toBe('manual');
      expect(options.headers).not.toHaveProperty('Authorization');
      return new Response(url.endsWith('.txt') ? 'verified' : html, { headers: { 'content-type': url.endsWith('.txt') ? 'text/plain' : 'text/html' } });
    });
    expect(urls).toEqual(['https://vibesave.xyz/', 'https://vibesave.xyz/20ada9fb628e09c03575.txt']);
    expect(result.map(c => c.level)).toEqual(['ok', 'ok']);
  });
  it('reports Cloudflare Access without following its redirect', async () => {
    const result = await probeVerification('https://vibesave.xyz/', [{ path: 'index.html', content: html }], async () => new Response(null, { status: 302, headers: { location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login' } }));
    expect(result[0].level).toBe('fail');
    expect(result[0].detail).toContain('Cloudflare Access');
  });
  it('reports missing saved tags and files as unchecked', async () => {
    const result = await probeVerification('https://vibesave.xyz/', [], async () => { throw new Error('must not fetch'); });
    expect(result.map(c => c.level)).toEqual(['warn', 'warn']);
  });
});
import { sandboxBlocksInstall, manifestHref, manifestProblems, serviceWorkerPath } from './project-verification';
describe('install checks', () => {
  it('flags isolated pages only', () => {
    expect(sandboxBlocksInstall('sandbox allow-scripts')).toBe(true);
    expect(sandboxBlocksInstall('sandbox allow-scripts allow-same-origin')).toBe(false);
    expect(sandboxBlocksInstall("default-src 'self'")).toBe(false);
  });
  it('finds the manifest link', () => {
    expect(manifestHref('<head><link rel="manifest" href="/manifest.webmanifest"></head>')).toBe('/manifest.webmanifest');
    expect(manifestHref('<head></head>')).toBe(null);
  });
  it('grades manifests', () => {
    const good = JSON.stringify({ name: 'V', start_url: '/', display: 'standalone', icons: [{ src: 'a.png', sizes: '192x192' }, { src: 'b.png', sizes: '512x512' }] });
    expect(manifestProblems(good)).toEqual({ problems: [], icons: ['a.png', 'b.png'] });
    expect(manifestProblems('{"name":"V"}').problems.length).toBe(4);
    expect(manifestProblems('nope').problems).toEqual(['Manifest is not valid JSON.']);
  });
  it('detects registered service workers', () => {
    expect(serviceWorkerPath([{ path: 'a', content: "navigator.serviceWorker.register('/sw.js')" }])).toBe('/sw.js');
    expect(serviceWorkerPath([{ path: 'a', content: '' }])).toBe(null);
  });
});

import { probeInstall } from './project-verification.server';
describe('live install probe', () => {
  const manifest = JSON.stringify({ name: 'VibeSave', start_url: '/', display: 'standalone', icons: [{ src: '/i192.png', sizes: '192x192' }, { src: '/i512.png', sizes: '512x512' }] });
  const site = (csp) => async (url) => {
    const u = String(url);
    if (u.endsWith('/')) return new Response('<html><head><link rel="manifest" href="/manifest.webmanifest"></head></html>', { headers: { 'content-type': 'text/html', 'content-security-policy': csp } });
    if (u.endsWith('.webmanifest')) return new Response(manifest, { headers: { 'content-type': 'application/manifest+json' } });
    return new Response('png', { headers: { 'content-type': 'image/png' } });
  };
  it('passes when page, manifest and icons are correct', async () => {
    const r = await probeInstall('https://vibesave.xyz/', [], site('sandbox allow-scripts allow-same-origin'));
    expect(r.map(c => c.level)).toEqual(['ok', 'ok', 'ok', 'ok', 'ok']);
  });
  it('fails while the page is isolated', async () => {
    const r = await probeInstall('https://vibesave.xyz/', [], site('sandbox allow-scripts'));
    expect(r[0].level).toBe('fail');
  });
});
