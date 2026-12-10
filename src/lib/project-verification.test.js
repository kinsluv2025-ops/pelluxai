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