// @vitest-environment happy-dom
/**
 * End to end through the real VibeSave Admin → Ads panel: the owner edits a card on screen, taps
 * "Validate & save networks", and the request runs the same save decision the server route uses
 * (prepareAdNetworkSave) against an in-memory copy of the saved ad list. Only the ad providers and DNS
 * are simulated.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import ts from 'typescript';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { checkAdConfiguration, parseAdNetworksSource, serializeAdNetworks } from '../lib/vibesave-ads';
import { prepareAdNetworkSave } from '../lib/vibesave-ad-urls.server';

// The page environment gives this file a non-file address, so resolve from the project root.
const require = createRequire(resolve(process.cwd(), 'package.json'));
const source = readFileSync(resolve(process.cwd(), 'src/project-templates/vibesave/hilltopads-panel.tsx.txt'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;

const SAVED_MESSAGE = 'Ad networks and placements validated and saved.';
const sharedScript = '<script async src="https://cdn.shared.example/ad.js"></script>';
const sharedTag = '<meta name="site-check" content="token-123" />';

function card(id, name, snippet, verificationTag = '') {
  return { id, name, publisherId: '', verificationTag, snippet, placements: ['home'], display: 'background', frequencyHours: 0 };
}

let store;      // what is "saved on the server"
let saveCalls;  // every save request and its outcome
let refusing;   // provider hosts that answer the automated check with HTTP 403
let missing;    // hosts that do not exist
let root;
let container;

/** Stand-in for the app-admin project function, running the real save decision. */
async function adminBackend(path, init) {
  const body = init?.body ? JSON.parse(init.body) : {};
  const saved = parseAdNetworksSource(store.networksFile);
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  if (path === '/api/admin/tags') {
    return reply({ verification: store.verification, ads: '', files: [], networks: saved, adsTxt: store.adsTxt, checks: checkAdConfiguration({ networks: saved, verification: store.verification, adsTxt: store.adsTxt }) });
  }
  if (path === '/api/admin/tags/stats') return reply({ rows: [] });
  if (path === '/api/admin/tags/networks/save') {
    const result = await prepareAdNetworkSave(saved, { networks: body.networks, verification: body.verification, adsTxt: typeof body.adsTxt === 'string' ? body.adsTxt : store.adsTxt, pageUrl: body.pageUrl });
    if (result.blocker) {
      saveCalls.push({ status: 422 });
      return reply({ error: `${result.blocker.network}: ${result.blocker.message} Nothing was saved.`, checks: result.checks }, 422);
    }
    store.networksFile = serializeAdNetworks(result.networks);
    store.verification = result.otherVerification.trim();
    saveCalls.push({ status: 200 });
    return reply({ ok: true, networks: result.networks, verification: store.verification, ads: '', adsTxt: store.adsTxt, files: [], checks: result.checks });
  }
  return reply({ error: 'unknown_action' }, 400);
}

function loadPanel() {
  const module = { exports: {} };
  const requireFor = (name) => (name === '../lib/pellux-cloud' ? { cloudFetch: adminBackend } : require(name));
  new Function('exports', 'require', 'module', compiled)(module.exports, requireFor, module);
  return module.exports.default;
}

const byTestId = (id) => container.querySelector(`[data-testid="${id}"]`);
const snippetBox = (id) => container.querySelector(`#snippet-${id}`);
const tagBox = (id) => container.querySelector(`#verification-${id}`);
const button = (label, scope = container) => [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);

async function until(check, what) {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)); });
  }
  throw new Error(`Timed out waiting for ${what}. Page says: ${container.textContent.slice(0, 600)}`);
}

async function type(element, value) {
  const proto = element.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(element, value);
    element.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

async function click(element) {
  await act(async () => { element.click(); });
}

async function openAdmin(networks, verification = '') {
  store = { networksFile: serializeAdNetworks(networks), verification, adsTxt: '' };
  const Panel = loadPanel();
  await act(async () => { root.render(React.createElement(Panel)); });
  await until(() => networks.every((network) => byTestId(`ad-network-${network.id}`)), 'the saved ad cards');
}

async function validateAndSave() {
  const before = saveCalls.length;
  await click(button('Validate & save networks'));
  await until(() => saveCalls.length > before && button('Validate & save networks'), 'the save to finish');
  return saveCalls[saveCalls.length - 1].status;
}

const savedCard = (id) => parseAdNetworksSource(store.networksFile).find((network) => network.id === id);

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  // The cards' live-status frames are not part of this flow; inert elements stand in for them.
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tag, ...rest) => createElement(tag === 'iframe' ? 'div' : tag, ...rest));
  saveCalls = [];
  refusing = new Set();
  missing = new Set();
  vi.stubGlobal('fetch', vi.fn(async (input) => {
    const url = new URL(String(input));
    if (url.hostname === 'dns.google') {
      const name = url.searchParams.get('name') ?? '';
      if (missing.has(name.replace(/\.$/, ''))) return Response.json({ Status: 3 });
      const type = url.searchParams.get('type');
      return Response.json({ Status: 0, Answer: [{ type: type === 'A' ? 1 : 28, data: type === 'A' ? '104.21.8.8' : '2606:4700::6811:808' }] });
    }
    if (refusing.has(url.hostname)) return new Response('Forbidden', { status: 403 });
    return new Response('window.adConfig={type:"popunder"};', { status: 200, headers: { 'content-type': 'application/javascript' } });
  }));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('VibeSave Admin → Ads: edit a card, Validate & save networks', () => {
  it('saves an edited snippet and clears the duplicate warning from both cards', async () => {
    await openAdmin([card('first', 'First ad', sharedScript), card('second', 'Second ad', sharedScript), card('third', 'Third ad', '<script src="https://cdn.other.example/ad.js"></script>')]);
    expect(byTestId('duplicate-ad-first')).not.toBeNull();
    expect(byTestId('duplicate-ad-second')).not.toBeNull();
    expect(byTestId('duplicate-ad-third')).toBeNull();
    expect(byTestId('duplicate-code-summary')).not.toBeNull();

    const fresh = '<script async src="https://cdn.fresh.example/ad.js"></script>';
    await type(snippetBox('second'), fresh);
    expect(byTestId('duplicate-ad-first')).toBeNull();
    expect(byTestId('duplicate-ad-second')).toBeNull();
    expect(byTestId('duplicate-code-summary')).toBeNull();

    expect(await validateAndSave()).toBe(200);
    expect(container.textContent).toContain(SAVED_MESSAGE);
    expect(savedCard('second').snippet).toBe(fresh);
    expect(savedCard('first').snippet).toBe(sharedScript);
    // The page now shows the saved copy, still without warnings.
    expect(snippetBox('second').value).toBe(fresh);
    expect(byTestId('duplicate-ad-first')).toBeNull();
    expect(byTestId('duplicate-ad-second')).toBeNull();
    expect(byTestId('duplicate-code-summary')).toBeNull();
  });

  it('saves after the repeated snippet is emptied, and after the repeated card is removed', async () => {
    await openAdmin([card('first', 'First ad', sharedScript), card('second', 'Second ad', sharedScript), card('third', 'Third ad', sharedScript)]);
    for (const id of ['first', 'second', 'third']) expect(byTestId(`duplicate-ad-${id}`)).not.toBeNull();

    await type(snippetBox('third'), '');
    expect(byTestId('duplicate-ad-third')).toBeNull();
    expect(byTestId('duplicate-ad-first')).not.toBeNull(); // first and second still repeat each other
    expect(await validateAndSave()).toBe(200);
    expect(container.textContent).toContain(SAVED_MESSAGE);
    expect(savedCard('third').snippet).toBe('');

    await click(button('Remove network', byTestId('ad-network-second')));
    expect(byTestId('ad-network-second')).toBeNull();
    expect(byTestId('duplicate-ad-first')).toBeNull();
    expect(byTestId('duplicate-code-summary')).toBeNull();
    expect(await validateAndSave()).toBe(200);
    expect(container.textContent).toContain(SAVED_MESSAGE);
    expect(savedCard('second')).toBeUndefined();
    expect(savedCard('first').snippet).toBe(sharedScript);
    expect(byTestId('duplicate-code-summary')).toBeNull();
  });

  it('saves an edited verification tag and clears only that warning', async () => {
    await openAdmin([
      card('first', 'First ad', '<script src="https://cdn.one.example/ad.js"></script>', sharedTag),
      card('second', 'Second ad', '<script src="https://cdn.two.example/ad.js"></script>', '<meta content="token-123" name="site-check">'),
    ]);
    expect(byTestId('duplicate-verification-first')).not.toBeNull();
    expect(byTestId('duplicate-verification-second')).not.toBeNull();

    await type(tagBox('second'), '');
    expect(byTestId('duplicate-verification-first')).toBeNull();
    expect(byTestId('duplicate-verification-second')).toBeNull();
    expect(await validateAndSave()).toBe(200);
    expect(savedCard('second').verificationTag).toBe('');
    expect(savedCard('first').verificationTag).toBe(sharedTag);
    expect(byTestId('duplicate-code-summary')).toBeNull();
  });

  it('still saves when untouched cards fail the check or are refused by their ad provider', async () => {
    refusing.add('cdn.refusing.example');
    missing.add('cdn.gone.example');
    await openAdmin([
      card('first', 'First ad', sharedScript),
      card('second', 'Second ad', sharedScript),
      card('refused', 'Refused ad', '<script src="https://cdn.refusing.example/ad.js"></script>'),
      card('stale', 'Stale ad', '<script src="https://cdn.gone.example/ad.js"></script>'),
    ]);

    const fresh = '<script async src="https://cdn.fresh.example/ad.js"></script>';
    await type(snippetBox('second'), fresh);
    expect(await validateAndSave()).toBe(200);
    expect(container.textContent).toContain(SAVED_MESSAGE);
    expect(savedCard('second').snippet).toBe(fresh);
    expect(byTestId('duplicate-code-summary')).toBeNull();
  });

  it('refuses a changed card whose script address does not exist and saves nothing', async () => {
    missing.add('cdn.missing.example');
    await openAdmin([card('first', 'First ad', sharedScript), card('second', 'Second ad', sharedScript)]);

    await type(snippetBox('second'), '<script src="https://cdn.missing.example/ad.js"></script>');
    expect(await validateAndSave()).toBe(422);
    expect(container.textContent).toContain('Nothing was saved.');
    expect(container.textContent).not.toContain(SAVED_MESSAGE);
    expect(savedCard('second').snippet).toBe(sharedScript);
  });
});
