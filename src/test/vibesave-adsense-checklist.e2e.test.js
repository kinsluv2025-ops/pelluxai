// @vitest-environment happy-dom
/**
 * Drives the real VibeSave Admin checklist screen: it reads the live files, asks the owner-only
 * checklist request (running the real rules) and shows what still needs attention.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { checkAdsenseReadiness, GOOGLE_ADS_WORDING, normalizeLiveSite, summarizeReadiness } from '../lib/vibesave-adsense-readiness';

const require = createRequire(resolve(process.cwd(), 'package.json'));
const source = readFileSync(resolve(process.cwd(), 'src/project-templates/vibesave/adsense-checklist-panel.tsx.txt'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;

const line = 'google.com, pub-1621523382635063, DIRECT, f08c47fec0942fa0';
const words = (count) => Array.from({ length: count }, () => 'word').join(' ');
const adsense = {
  id: 'adsense', name: 'Google AdSense', publisherId: 'pub-1621523382635063',
  verificationTag: '<meta name="google-adsense-account" content="ca-pub-1621523382635063" />',
  snippet: '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1621523382635063"></script>',
  placements: ['home'], display: 'background',
};
let saved;       // the saved site the request reads
let liveFiles;   // what the live address serves
let requests;
let failing;
let root;
let container;

async function adminBackend(path, init) {
  const body = init?.body ? JSON.parse(init.body) : {};
  requests.push({ path, body });
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  if (path !== '/api/admin/adsense-readiness') return reply({ error: 'unknown_action' }, 400);
  if (failing === 'unpublished') return reply({ error: 'invalid_input' }, 400);
  if (failing) return reply({ error: 'Could not load the checklist. Try again.' }, 503);
  const items = checkAdsenseReadiness({ ...saved, live: normalizeLiveSite(body.live) });
  return reply({ items, summary: summarizeReadiness(items), checkedAt: '2026-12-15T16:00:00.000Z' });
}

function loadPanel() {
  const module = { exports: {} };
  const requireFor = (name) => (name === '../lib/pellux-cloud' ? { cloudFetch: adminBackend } : require(name));
  new Function('exports', 'require', 'module', compiled)(module.exports, requireFor, module);
  return module.exports.default;
}
const item = (id) => container.querySelector(`[data-testid="adsense-item-${id}"]`);
const summary = () => container.querySelector('[data-testid="adsense-checklist-summary"]');
const button = (label) => [...container.querySelectorAll('button')].find((element) => element.textContent.trim() === label);
async function until(check, what) {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
  }
  throw new Error(`Timed out waiting for ${what}. Page says: ${container.textContent.slice(0, 600)}`);
}
async function openAdmin() {
  const Panel = loadPanel();
  await act(async () => { root.render(React.createElement(Panel)); });
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.happyDOM.setURL('https://vibesave.xyz/');
  requests = [];
  failing = false;
  saved = {
    pages: {
      privacy: { title: 'Privacy Policy', body: `${words(200)} We use cookies and advertising networks. Contact support@vibesave.xyz.` },
      about: { title: 'About', body: words(80) },
      contact: { title: 'Contact Us', body: 'Email: support@vibesave.xyz' },
    },
    footerSource: '<nav><a href="/privacy-policy">Privacy Policy</a><a href="/about">About</a><a href="/contact">Contact Us</a></nav>',
    appSource: "'/privacy-policy' How it works",
    networks: [adsense], verification: adsense.verificationTag, adsTxt: line,
  };
  liveFiles = { '/ads.txt': { status: 200, body: line }, '/robots.txt': { status: 200, body: 'User-agent: *\nAllow: /' }, '/sitemap.xml': { status: 200, body: `<urlset><url><loc>https://${location.hostname}/</loc></url></urlset>` } };
  vi.stubGlobal('fetch', vi.fn(async (input) => {
    const file = liveFiles[new URL(String(input)).pathname];
    if (!file) throw new TypeError('Failed to fetch');
    return new Response(file.body, { status: file.status });
  }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.unstubAllGlobals();
});

describe('VibeSave Admin → AdSense approval checklist', () => {
  it('explains itself before the site has received the checklist', async () => {
    failing = 'unpublished';
    await openAdmin();
    await until(() => container.querySelector('[role="alert"]'), 'the notice');
    expect(container.querySelector('[role="alert"]').textContent).toContain('not switched on yet');
    expect(summary()).toBeNull();
  });

  it('shows what still needs attention and how to fix it', async () => {
    await openAdmin();
    await until(() => summary(), 'the checklist');
    expect(summary().textContent).toContain('1 thing still needs attention');
    expect(item('privacy-google-ads').dataset.status).toBe('attention');
    expect(item('privacy-google-ads').textContent).toContain('Needs attention');
    expect(item('privacy-google-ads').textContent).toContain(GOOGLE_ADS_WORDING);
    expect(item('ads-txt-live').dataset.status).toBe('pass');
    expect(item('ads-txt-live').textContent).not.toContain('What to do');
    expect(item('google-content-review').textContent).toContain('Check yourself');
    for (const group of ['policy', 'content', 'navigation', 'adstxt']) expect(container.querySelector(`[data-testid="adsense-group-${group}"]`)).not.toBeNull();
    expect(requests[0].body.live.adsTxt).toEqual({ status: 200, body: line });
  });

  it('updates after the owner fixes the page and taps Check again', async () => {
    await openAdmin();
    await until(() => summary(), 'the checklist');
    saved.pages.privacy.body += ' ' + GOOGLE_ADS_WORDING;
    await act(async () => { button('Check again').click(); });
    await until(() => item('privacy-google-ads')?.dataset.status === 'pass', 'the fixed item');
    expect(summary().textContent).toContain('Everything we can check is ready');
  });

  it('flags a live ads.txt that stopped being served', async () => {
    liveFiles['/ads.txt'] = { status: 404, body: 'Not found' };
    await openAdmin();
    await until(() => summary(), 'the checklist');
    expect(item('ads-txt-live').dataset.status).toBe('attention');
    expect(item('ads-txt-saved').dataset.status).toBe('pass');
  });

  it('asks the owner to check on the live address when the files cannot be read from here', async () => {
    liveFiles = {};
    await openAdmin();
    await until(() => summary(), 'the checklist');
    for (const id of ['ads-txt-live', 'robots-allows-google', 'sitemap-own-pages']) expect(item(id).dataset.status).toBe('manual');
  });

  it('shows an error, never an empty or passing checklist, when it cannot load', async () => {
    failing = true;
    await openAdmin();
    await until(() => container.querySelector('[role="alert"]'), 'the error');
    expect(container.querySelector('[role="alert"]').textContent).toContain('Could not load the checklist');
    expect(summary()).toBeNull();
    failing = false;
    await act(async () => { button('Check again').click(); });
    await until(() => summary(), 'the checklist after retry');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});
