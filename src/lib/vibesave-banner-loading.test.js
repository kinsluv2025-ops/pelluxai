import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../project-templates/vibesave/ad-placements.tsx.txt', import.meta.url), 'utf8');
const bridge = source.match(/analyticsBridge = `<script>([\s\S]*?)<\\\/script>`;/)[1].replace('${JSON.stringify(displayId)}', '"test-display"');
function setup(complete, naturalWidth, onerror = null) {
  const image = { complete, naturalWidth, onerror, addEventListener: vi.fn() };
  const postMessage = vi.fn(); const tasks = [];
  runInNewContext(bridge, { document: { images: [image], addEventListener() {} }, parent: { postMessage }, queueMicrotask: task => tasks.push(task), setTimeout: task => task() });
  return { image, postMessage, tasks, error: image.addEventListener.mock.calls.find(([name]) => name === 'error')[1], load: image.addEventListener.mock.calls.find(([name]) => name === 'load')[1] };
}
describe('image banner loading', () => {
  it('does not announce success or failure while the image is pending', () => { expect(setup(false, 0).postMessage).not.toHaveBeenCalled(); });
  it('keeps a successfully loaded hosted image visible', () => { expect(setup(true, 728).postMessage).toHaveBeenCalledWith({ type: 'banner-loaded', displayId: 'test-display' }, '*'); });
  it('waits for the inline fallback before deciding failure', () => {
    const state = setup(false, 0); state.image.complete = true; state.error();
    state.image.complete = false; state.tasks.shift()();
    expect(state.postMessage).not.toHaveBeenCalled();
    state.image.complete = true; state.image.naturalWidth = 728; state.load();
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'banner-loaded', displayId: 'test-display' }, '*');
  });
  it('announces final failure after both image sources fail', () => {
    const state = setup(false, 0); state.image.complete = true; state.error(); state.tasks.shift()();
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'banner-failed', displayId: 'test-display' }, '*');
  });
  it('does not remove the slot before a pending inline fallback handler runs', () => { expect(setup(true, 0, () => {}).postMessage).not.toHaveBeenCalled(); });
  it('handles an image that already failed before listeners were attached', () => { expect(setup(true, 0).postMessage).toHaveBeenCalledWith({ type: 'banner-failed', displayId: 'test-display' }, '*'); });
});

const visibilityBridge = source.match(/visibilityBridge = `<script>([\s\S]*?)<\\\/script>`;/)[1].replace('${JSON.stringify(displayId)}', '"test-display"');

function setupScriptAd(elements) {
  let current = elements;
  const postMessage = vi.fn();
  let scheduled = null;
  let clock = 0;
  runInNewContext(visibilityBridge, {
    document: { body: { querySelectorAll: () => current } },
    window: { innerWidth: 360, innerHeight: 280 },
    parent: { postMessage },
    getComputedStyle: (el) => el.style ?? { display: 'block', visibility: 'visible', opacity: '1' },
    setTimeout: (fn) => { scheduled = fn; return 1; },
    clearTimeout: () => {},
    Date: { now: () => clock },
  });
  return {
    postMessage,
    setElements(next) { current = next; },
    tick(ms = 300) { clock += ms; const fn = scheduled; scheduled = null; fn?.(); },
    ticks(n, ms) { for (let i = 0; i < n; i += 1) this.tick(ms); },
  };
}

const card = () => ({
  tagName: 'DIV',
  textContent: 'Sponsored',
  style: { display: 'block', visibility: 'visible', opacity: '1' },
  getBoundingClientRect: () => ({ left: 0, right: 320, top: 0, bottom: 92, width: 320, height: 92 }),
});

describe('script ad visibility', () => {
  it('stays hidden when empty or containing only scripts and tracking pixels', () => {
    const state = setupScriptAd([
      { tagName: 'SCRIPT', getBoundingClientRect: () => ({ top: 0, bottom: 0, width: 0, height: 0 }) },
      { tagName: 'IMG', getBoundingClientRect: () => ({ top: 0, bottom: 1, width: 1, height: 1 }) },
    ]);
    state.ticks(6);
    expect(state.postMessage).not.toHaveBeenCalled();
  });

  it('reveals once a visible ad has settled and hides again when it is closed', () => {
    const state = setupScriptAd([]);
    state.ticks(3);
    expect(state.postMessage).not.toHaveBeenCalled();
    state.setElements([card()]);
    state.tick(300);
    expect(state.postMessage).not.toHaveBeenCalled();
    state.ticks(2, 700);
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
    state.setElements([]);
    state.tick(600);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-empty', displayId: 'test-display' }, '*');
  });

  it('hides again when only an empty transparent wrapper div remains after closing', () => {
    const state = setupScriptAd([card()]);
    state.ticks(3, 500);
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
    state.setElements([
      { tagName: 'DIV', textContent: '', style: { display: 'block', visibility: 'visible', opacity: '1', backgroundColor: 'rgba(0, 0, 0, 0)', backgroundImage: 'none' }, getBoundingClientRect: () => ({ left: 0, right: 360, top: 0, bottom: 280, width: 360, height: 280 }) },
    ]);
    state.tick(600);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-empty', displayId: 'test-display' }, '*');
  });

  it('hides again when a floating ad fades out or slides off-screen', () => {
    const ad = card();
    const state = setupScriptAd([ad]);
    state.ticks(3, 500);
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
    ad.style = { display: 'block', visibility: 'visible', opacity: '0' };
    state.tick(600);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-empty', displayId: 'test-display' }, '*');
    ad.style = { display: 'block', visibility: 'visible', opacity: '1' };
    state.ticks(3, 500);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-ready', displayId: 'test-display' }, '*');
    ad.getBoundingClientRect = () => ({ left: 400, right: 720, top: 0, bottom: 92, width: 320, height: 92 });
    state.tick(600);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-empty', displayId: 'test-display' }, '*');
  });

  it('reports its height only once so the frame cannot keep resizing', () => {
    const ad = card();
    const state = setupScriptAd([ad]);
    state.ticks(3, 500);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
    state.setElements([]);
    state.tick(600);
    state.setElements([ad]);
    state.ticks(3, 500);
    const sized = state.postMessage.mock.calls.filter(([m]) => m.type === 'ad-ready' && m.height !== undefined);
    expect(sized).toHaveLength(1);
  });

  it('caps how many elements it inspects on each check', () => {
    const state = setupScriptAd(Array.from({ length: 900 }, card));
    state.ticks(3, 500);
    expect(state.postMessage).toHaveBeenLastCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
  });
});
