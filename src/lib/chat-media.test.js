import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';
const code = transform(readFileSync(new URL('./chat-media.ts', import.meta.url), 'utf8'), { transforms: ['typescript', 'imports'] }).code;
const module = { exports: {} };
new Function('exports', 'module', code)(module.exports, module);
const { encodeChatMedia, parseChatMedia, detectMediaIntent } = module.exports;
const id = '00000000-0000-4000-8000-000000000001';
test('saved video reference survives reopening without retaining expiring URLs', () => {
  assert.deepEqual(parseChatMedia(encodeChatMedia({ kind: 'video', id, prompt: 'Ocean waves' })), { kind: 'video', id, prompt: 'Ocean waves' });
});
test('image references preserve authenticated delivery URL', () => {
  const media = { kind: 'image', id, prompt: 'A cat', url: `/api/generations/${id}/media` };
  assert.deepEqual(parseChatMedia(encodeChatMedia(media)), media);
});
test('untrusted embedded media rejects scripts and invalid IDs', () => {
  assert.equal(parseChatMedia(encodeChatMedia({ kind: 'image', id, prompt: 'Cat', url: 'javascript:alert(1)' })), null);
  assert.equal(parseChatMedia(encodeChatMedia({ kind: 'video', id: 'bad', prompt: 'Cat' })), null);
});
test('explicit creation requests work in Chat without misrouting ordinary questions', () => {
  assert.equal(detectMediaIntent('Generate an image of a cat'), 'image');
  assert.equal(detectMediaIntent('Create a 5-second video of waves'), 'video');
  assert.equal(detectMediaIntent('How do I create an image?'), 'chat');
});