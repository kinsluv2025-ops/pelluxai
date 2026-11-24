import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';
const code = transform(readFileSync(new URL('./video-progress.ts', import.meta.url), 'utf8'), { transforms: ['typescript', 'imports'] }).code;
const module = { exports: {} };
new Function('exports', 'module', code)(module.exports, module);
const { CHAT_VIDEO_MODEL, isVideoSettled, videoPollInterval } = module.exports;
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