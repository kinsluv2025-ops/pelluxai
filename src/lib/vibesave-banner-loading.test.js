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
