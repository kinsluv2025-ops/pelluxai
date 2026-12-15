import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';

const source = readFileSync(new URL('../project-templates/vibesave/hilltopads-panel.tsx.txt', import.meta.url), 'utf8');
const helpers = source.slice(source.indexOf('type Placement ='), source.indexOf('/** Format samples are inert'));
const code = ts.transpileModule(helpers, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {};
new Function('exports', 'require', code)(exports, createRequire(import.meta.url));
const { adMonitorBase, adLiveState, adLiveMonitorDocument, adsterraMonitorDocument } = exports;

const script = {
  id: 'network-3', name: 'In-Page Push', publisherId: '', verificationTag: '',
  snippet: '<script src="https://example.com/ad.js"></script>', placements: ['home', 'results'], display: 'inpage',
};
const banner = {
  id: 'banner-1', name: 'Banner', publisherId: '', verificationTag: '',
  snippet: '<a href="https://example.com/"><img src="https://example.com/a.gif"></a>', placements: ['home'], display: 'banner', frequencyHours: 6,
};

function runBannerBridge(images) {
  const listeners = {};
  const timers = [];
  const postMessage = vi.fn();
  const bridge = adLiveMonitorDocument(banner, 'check-9').match(/<script>([\s\S]*?)<\/script>/)[1];
  runInNewContext(bridge, {
    window: { addEventListener: (name, handler) => { listeners[name] = handler; } },
    document: { get images() { return images; } },
    parent: { postMessage },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); },
    Array,
    URL,
  });
  return { listeners, timers, postMessage };
}

describe('VibeSave Admin ad card live status', () => {
  it('gives scripts and image banners an HTTPS base for relative URLs', () => {
    expect(adMonitorBase('https://vibesave.xyz/admin')).toBe('https://vibesave.xyz/');
    expect(adMonitorBase('data:text/html,test')).toBe('https://vibesave.xyz/');
    expect(adMonitorBase('null')).toBe('https://vibesave.xyz/');
    expect(adLiveMonitorDocument(script, 'c')).toContain('<base href="https://vibesave.xyz/">');
    expect(adLiveMonitorDocument(banner, 'c')).toContain('<base href="https://vibesave.xyz/">');
  });
  it('is live only when the saved card is switched on, has code and its load check passed', () => {
    expect(adLiveState(script, { ...script }, 'loaded')).toBe('live');
    expect(adLiveState(script, { ...script }, undefined)).toBe('unchecked');
    expect(adLiveState(script, { ...script }, 'checking')).toBe('checking');
    expect(adLiveState(script, { ...script }, 'failed')).toBe('failed');
    expect(adLiveState(script, { ...script }, 'timeout')).toBe('timeout');
  });

  it('never shows live for unsaved edits or a card that was not saved', () => {
    expect(adLiveState({ ...script, snippet: script.snippet + ' ' }, script, 'loaded')).toBe('unsaved');
    expect(adLiveState({ ...script, placements: ['home'] }, script, 'loaded')).toBe('unsaved');
    expect(adLiveState({ ...script, display: 'banner' }, script, 'loaded')).toBe('unsaved');
    expect(adLiveState({ ...banner, frequencyHours: 0 }, banner, 'loaded')).toBe('unsaved');
    expect(adLiveState(script, undefined, 'loaded')).toBe('unsaved');
  });

  it('ignores the order of the selected pages and name-only edits', () => {
    expect(adLiveState({ ...script, name: 'Renamed', placements: ['results', 'home'] }, script, 'loaded')).toBe('live');
  });

  it('shows off without a selected page and no ad code without a snippet', () => {
    const off = { ...script, placements: [] };
    expect(adLiveState(off, { ...off }, 'loaded')).toBe('off');
    const empty = { ...script, snippet: '  ' };
    expect(adLiveState(empty, { ...empty }, 'loaded')).toBe('nocode');
  });

  it('keeps the script monitor for script networks', () => {
    expect(adLiveMonitorDocument(script, 'c')).toBe(adsterraMonitorDocument(script, 'c'));
  });

  it('reports an image banner as loaded only when every image displays', () => {
    const { listeners, timers, postMessage } = runBannerBridge([{ complete: true, naturalWidth: 728 }]);
    listeners.load();
    expect(timers).toHaveLength(0);
    expect(postMessage).toHaveBeenCalledWith({ type: 'vibesave-adsterra-load', checkId: 'check-9', status: 'loaded' }, '*');
  });

  it('waits once for a fallback image, then reports a broken banner as failed', () => {
    const image = { complete: true, naturalWidth: 0 };
    const { listeners, timers, postMessage } = runBannerBridge([image]);
    listeners.load();
    expect(postMessage).not.toHaveBeenCalled();
    expect(timers[0].ms).toBe(3000);
    timers[0].fn();
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }), '*');
  });

  it('accepts a fallback image that displays during the wait, and fails a banner without images', () => {
    const image = { complete: true, naturalWidth: 0 };
    const first = runBannerBridge([image]);
    first.listeners.load();
    image.naturalWidth = 728;
    first.timers[0].fn();
    expect(first.postMessage).toHaveBeenCalledWith(expect.objectContaining({ status: 'loaded' }), '*');
    const none = runBannerBridge([]);
    none.listeners.load();
    none.timers[0].fn();
    expect(none.postMessage).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }), '*');
  });
});
