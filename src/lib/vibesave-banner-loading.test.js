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
  let mutate = () => {};
  class FakeObserver { constructor(cb) { mutate = cb; } observe() {} }
  runInNewContext(visibilityBridge, {
    document: { body: { querySelectorAll: () => current }, addEventListener() {} },
    window: { addEventListener() {} },
    parent: { postMessage },
    MutationObserver: FakeObserver,
    getComputedStyle: (el) => el.style ?? { display: 'block', visibility: 'visible', opacity: '1' },
  });
  return { postMessage, setElements(next) { current = next; mutate(); } };
}

describe('script ad visibility', () => {
  it('stays hidden when empty or containing only scripts and tracking pixels', () => {
    const state = setupScriptAd([
      { tagName: 'SCRIPT', getBoundingClientRect: () => ({ top: 0, bottom: 0, width: 0, height: 0 }) },
      { tagName: 'IMG', getBoundingClientRect: () => ({ top: 0, bottom: 1, width: 1, height: 1 }) },
    ]);
    expect(state.postMessage).not.toHaveBeenCalled();
  });
  it('reveals when a visible ad element renders and hides again when closed', () => {
    const state = setupScriptAd([]);
    expect(state.postMessage).not.toHaveBeenCalled();
    state.setElements([{ tagName: 'DIV', getBoundingClientRect: () => ({ top: 0, bottom: 92, width: 320, height: 92 }) }]);
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'ad-ready', displayId: 'test-display', height: 92 }, '*');
    state.setElements([]);
    expect(state.postMessage).toHaveBeenCalledWith({ type: 'ad-empty', displayId: 'test-display' }, '*');
  });
});
