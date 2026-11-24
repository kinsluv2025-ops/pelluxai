import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';

function setup(response, limit = 100) {
  const saved = [];
  const modules = {
    '@/lib/video-delivery.server': { fetchVideoMedia: async () => response },
    '@/lib/project-storage.server': { MAX_UPLOAD_BYTES: limit,
      putObject: async (...args) => saved.push(args) },
    '@lovable.dev/ai-gateway': { downloadVideo: async () => ({ toResponse: () => response }) },
  };
  const source = readFileSync(new URL('./video-archive.server.ts', import.meta.url), 'utf8').replace(/\bimport\(([^)]+)\)/g, 'imports($1)');
  const code = transform(source, { transforms: ['typescript', 'imports'] }).code;
  const module = { exports: {} };
  new Function('exports', 'module', 'require', 'imports', code)(module.exports, module, k => modules[k], async k => modules[k]);
  return { archiveVideo: module.exports.archiveVideo, saved };
}

test('direct results are retained at a stable owner-scoped private key', async () => {
  const x = setup(new Response(new Uint8Array([1, 2, 3])));
  assert.equal(await x.archiveVideo('owner', 'generation', 'xai:job', 'https://example.com/video.mp4'), '/api/public/video/generation');
  assert.equal(x.saved[0][0], 'owner'); assert.equal(x.saved[0][1], 'videos/generation.mp4');
  assert.deepEqual(Array.from(new Uint8Array(x.saved[0][2])), [1, 2, 3]);
});
test('gateway results use the same private archive instead of expiring addresses', async () => {
  const x = setup(new Response(new Uint8Array([1])));
  await x.archiveVideo('owner', 'generation', 'video_1234567890');
  assert.equal(x.saved.length, 1);
});
test('oversized video streams are refused before writing storage', async () => {
  const x = setup(new Response(new Uint8Array([1, 2, 3])), 2);
  await assert.rejects(x.archiveVideo('owner', 'generation', 'xai:job', 'https://example.com/v.mp4'), /storage file limit/);
  assert.equal(x.saved.length, 0);
});
test('missing provider content never becomes a completed saved video', async () => {
  const x = setup(new Response(null, { status: 404 }));
  await assert.rejects(x.archiveVideo('owner', 'generation', 'xai:job', 'https://example.com/v.mp4'), /could not be saved/);
  assert.equal(x.saved.length, 0);
});