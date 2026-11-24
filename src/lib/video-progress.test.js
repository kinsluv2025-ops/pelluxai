import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';
const code = transform(readFileSync(new URL('./video-progress.ts', import.meta.url), 'utf8'), { transforms: ['typescript', 'imports'] }).code;
const module = { exports: {} };
new Function('exports', 'module', code)(module.exports, module);
const { CHAT_VIDEO_MODEL, isVideoSettled, videoPollInterval, shouldPollVideo, createVideoStartGuard, playableVideoParts } = module.exports;
test('chat defaults to the approved saved Grok video model', () => {
  assert.equal(CHAT_VIDEO_MODEL, 'xai/grok-imagine-video-1.5');
});
test('completed and failed saved videos stop provider polling', () => {
  assert.equal(isVideoSettled('completed'), true);
  assert.equal(isVideoSettled('failed'), true);
  assert.equal(videoPollInterval('completed'), false);
  assert.equal(videoPollInterval('failed'), false);
});
test('pending jobs and temporary read failures keep polling', () => {
  assert.equal(isVideoSettled('processing'), false);
  assert.equal(videoPollInterval('processing'), 8000);
  assert.equal(videoPollInterval(undefined), 8000);
});
test('realtime refreshes do not repoll a video within eight seconds', () => {
  const now = Date.parse('2026-11-24T12:00:00Z');
  assert.equal(shouldPollVideo({ lastCheckedAt: '2026-11-24T11:59:59Z' }, now), false);
  assert.equal(shouldPollVideo({ lastCheckedAt: '2026-11-24T11:59:52Z' }, now), true);
  assert.equal(shouldPollVideo({}, now), true);
});
test('duplicate composer or preview events start once until the request settles', () => {
  const guard = createVideoStartGuard();
  assert.equal(guard.begin(), true); assert.equal(guard.begin(), false);
  guard.finish(); assert.equal(guard.begin(), true);
});
test('long-video playback stops at a missing or pending earlier part', () => {
  const part = (n, status = 'completed') => ({ metadata: { part: n }, status, output_url: `/part-${n}` });
  assert.deepEqual(playableVideoParts([part(3), part(1), part(2, 'processing')]).map(p => p.metadata.part), [1]);
  assert.deepEqual(playableVideoParts([part(2), part(1), part(3)]).map(p => p.metadata.part), [1, 2, 3]);
});