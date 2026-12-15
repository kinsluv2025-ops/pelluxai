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
const { ADSTERRA_STATISTICS_URL, isAdsterraNetwork, adsterraMonitorDocument } = exports;

const popunder = {
  id: 'adsterra-popunder', name: 'Adsterra Popunder', publisherId: '32875628',
  snippet: '<script data-cfasync="false" src="https://accountut.com/1/f368de836ce70c430ee71f2e84ff1f90"></script>',
  placements: ['home', 'results', 'download'], display: 'background', verificationTag: '',
};
const socialBar = {
  id: 'adsterra-socialbar', name: 'Adsterra Social Bar', publisherId: '32875629',
  snippet: '<script data-cfasync="false" src="https://bellnewyork.org/14/8ab1e447b6e32a847cf5b15b27223773"></script>',
  placements: ['home', 'results', 'download'], display: 'inpage', verificationTag: '',
};

function monitorBridge(unit, checkId = 'check-1') {
  const document = adsterraMonitorDocument(unit, checkId);
  expect(document.endsWith(`${unit.snippet}</body></html>`)).toBe(true);
  const match = document.match(/<script>([\s\S]*?)<\/script>/);
  expect(match).toBeTruthy();
  return match[1];
}

function runBridge(unit) {
  const listeners = {};
  const postMessage = vi.fn();
  runInNewContext(monitorBridge(unit), {
    window: { addEventListener: (name, handler) => { listeners[name] = handler; } },
    parent: { postMessage },
  });
  return { listeners, postMessage };
}

describe('VibeSave Adsterra Admin dashboard', () => {
  it('finds both saved Adsterra units without including other providers', () => {
    expect(isAdsterraNetwork(popunder)).toBe(true);
    expect(isAdsterraNetwork(socialBar)).toBe(true);
    expect(isAdsterraNetwork({ name: 'HilltopAds', snippet: '<script src="https://nautical-hand.com/ad.js"></script>' })).toBe(false);
  });

  it('uses the secure Adsterra Statistics destination for report links', () => {
    expect(ADSTERRA_STATISTICS_URL).toBe('https://beta.publishers.adsterra.com/statistics');
    expect(source.match(/href=\{ADSTERRA_STATISTICS_URL\}/g)).toHaveLength(2);
    expect(source).toContain('Filter by Placement ID {placementId}');
  });

  it('reports a script that finishes loading without claiming an impression', () => {
    const { listeners, postMessage } = runBridge(popunder);
    listeners.load();
    expect(postMessage).toHaveBeenCalledWith({ type: 'vibesave-adsterra-load', checkId: 'check-1', status: 'loaded' }, '*');
    expect(source).toContain('does not confirm ad delivery, impressions or earnings');
  });

  it('reports script request failure once and ignores the later window load', () => {
    const { listeners, postMessage } = runBridge(socialBar);
    listeners.error({ target: { tagName: 'SCRIPT' } });
    listeners.load();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({ type: 'vibesave-adsterra-load', checkId: 'check-1', status: 'failed' }, '*');
  });

  it('does not confuse an unrelated resource error with a script load failure', () => {
    const { listeners, postMessage } = runBridge(popunder);
    listeners.error({ target: { tagName: 'IMG' } });
    listeners.load();
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ status: 'loaded' }), '*');
  });

  it('checks the frame source and check ID, removes popup access, and bounds every check', () => {
    expect(source).toContain("frame.setAttribute('sandbox', 'allow-scripts')");
    expect(source).toContain('event.source !== frame.contentWindow');
    expect(source).toContain("event.data?.checkId !== checkId");
    expect(source).toContain("checkId, 'timeout'), 15_000");
    const monitor = source.slice(source.indexOf('const checkAdsterra ='), source.indexOf('useEffect(() => {\n    if (!loaded)'));
    expect(monitor).not.toContain('allow-popups');
    expect(monitor).not.toContain('allow-same-origin');
  });
});
