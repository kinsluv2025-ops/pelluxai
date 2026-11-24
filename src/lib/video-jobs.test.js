import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';

function setup({ status = 'processing', poll = { status: 'completed', url: 'https://media.example/video.mp4' }, insufficient = false, count = 1, archiveError = null, createError = null } = {}) {
  const rows = Array.from({ length: count }, (_, i) => ({ id: `video-${i}`, type: 'video', status, job_id: `xai:job-${i}`, output_url: status === 'completed' ? '/protected' : null, metadata: {}, model: 'xai/grok-imagine-video-1.5', prompt: 'test', created_at: '2020-01-01T00:00:00Z', user_id: 'owner' }));
  const calls = { starts: 0, polls: 0, spends: 0, refunds: 0, chargedAmount: null, refundedAmount: null };
  let cost = 60;
  const db = { from(table) {
    let update, inserting, max = Infinity; const filters = [];
    const q = {
      select() { return q; }, eq(k, v) { filters.push(r => r[k] === v); return q; },
      not(k, op, v) { filters.push(r => op === 'in' ? !['completed', 'failed'].includes(r[k]) : r[k] !== null); return q; },
      order() { return q; }, limit(n) { max = n; return q; },
      insert(v) { inserting = v; return q; }, update(v) { update = v; return q; },
      async single() { return execute(true); }, async maybeSingle() { return execute(true); },
      then(resolve, reject) { return Promise.resolve(execute(false)).then(resolve, reject); },
    };
    function execute(single) {
      if (table !== 'generations') return { data: null, error: null };
      if (inserting) { const row = { ...inserting, id: 'new-video' }; rows.push(row); return { data: row, error: null }; }
      const selected = rows.filter(r => filters.every(f => f(r))).slice(0, max);
      if (update) selected.forEach(r => Object.assign(r, update));
      return { data: single ? selected[0] ?? null : selected, error: null };
    }
    return q;
  } };
  class InsufficientCreditsError extends Error {}
  class RateLimitError extends Error {}
  const modules = {
    '@/lib/video-archive.server': { archiveVideo: async (_, id) => { if (archiveError) throw archiveError; return `/api/public/video/${id}`; } },
    '@/lib/validation': { videoRequestSchema: { parse: x => x } },
    '@/lib/video-errors': { categorizeVideoError: () => 'provider_failure' },
    '@/lib/video-progress': { isVideoSettled: s => s === 'completed' || s === 'failed', shouldPollVideo: () => true },
    '@/lib/video-link.server': { signVideoUrl: async (url, id) => url ? `/protected/${id}` : null },
    '@/lib/api-guard.server': { enforceRateLimit() {} },
    '@/lib/rate-limit.server': { RateLimitError },
    '@/lib/credits.server': { InsufficientCreditsError, getCreditRules: async () => ({ costs: { video: cost } }),
      spendCredits: async (_, __, amount) => { calls.spends++; calls.chargedAmount = amount; if (insufficient) throw new InsufficientCreditsError(); },
      refundCredits: async (_, __, amount) => { calls.refunds++; calls.refundedAmount = amount; } },
    '@/lib/ai/providers.server': { resolveProvider: async (_, model) => ({ model }), videoProvider: {
      id: 'adapter', createVideo: async () => { calls.starts++; if (createError) { cost = 120; throw createError; } return { id: 'xai:new', status: 'processing' }; },
      getVideoStatus: async () => { calls.polls++; if (poll instanceof Error) throw poll; return poll; },
    } },
  };
  const source = readFileSync(new URL('./video-jobs.server.ts', import.meta.url), 'utf8').replace(/\bimport\(([^)]+)\)/g, 'imports($1)');
  const code = transform(source, { transforms: ['typescript', 'imports'] }).code;
  const module = { exports: {} };
  new Function('exports', 'module', 'require', 'imports', code)(module.exports, module, k => modules[k], async k => modules[k]);
  return { ...module.exports, db, calls, rows };
}

test('selected saved-key video starts exactly one charged job without gateway readiness', async () => {
  const x = setup(); const result = await x.startVideoJob({ prompt: 'test', model: 'xai/grok-imagine-video-1.5' }, { supabase: x.db, userId: 'owner' });
  assert.equal(result.ok, true); assert.equal(x.calls.starts, 1); assert.equal(x.calls.spends, 1);
  assert.equal(x.rows.at(-1).model, 'xai/grok-imagine-video-1.5');
});
test('insufficient purchased credits reject video before provider creation', async () => {
  const x = setup({ insufficient: true }); const r = await x.startVideoJob({ prompt: 'test' }, { supabase: x.db, userId: 'owner' });
  assert.equal(r.ok, false); assert.match(r.error, /60 purchased credits/); assert.equal(x.calls.starts, 0);
});
test('completed saved videos are returned without provider reads or replacement', async () => {
  const x = setup({ status: 'completed' }); const r = await x.refreshVideoJob(x.db, 'video-0');
  assert.equal(r.status, 'completed'); assert.equal(x.calls.polls, 0); assert.equal(x.calls.starts, 0);
});
test('a failed remote video is saved as failed, never resubmitted automatically', async () => {
  const x = setup({ poll: { status: 'failed' } }); const r = await x.refreshVideoJob(x.db, 'video-0');
  assert.equal(r.status, 'failed'); assert.equal(x.calls.starts, 0); assert.equal(x.calls.spends, 0);
});
test('slow pending videos keep their original job, regardless of age', async () => {
  const x = setup({ poll: { status: 'processing' } }); const r = await x.refreshVideoJob(x.db, 'video-0');
  assert.equal(r.job_id, 'xai:job-0'); assert.equal(r.status, 'processing'); assert.equal(x.calls.starts, 0);
});
test('temporary status failure keeps job pending for a later read', async () => {
  const x = setup({ poll: Object.assign(new Error('temporary'), { status: 503 }) });
  assert.equal((await x.refreshVideoJob(x.db, 'video-0')).status, 'processing'); assert.equal(x.calls.starts, 0);
});
test('provider denial stops subsequent automated polls without another generation', async () => {
  const x = setup({ poll: Object.assign(new Error('denied'), { status: 403 }) });
  assert.equal((await x.refreshVideoJob(x.db, 'video-0')).status, 'failed');
  await x.refreshVideoJob(x.db, 'video-0'); assert.equal(x.calls.polls, 1); assert.equal(x.calls.starts, 0);
});
test('background work is bounded and caller scoped', async () => {
  const x = setup({ count: 6 }); assert.equal(await x.refreshPendingVideos(x.db, 'owner', 2), 2);
  assert.equal(x.calls.polls, 2); assert.equal(await x.refreshPendingVideos(x.db, 'other', 2), 0);
});
test('completion saves the private archive marker and a protected link', async () => {
  const x = setup(); const r = await x.refreshVideoJob(x.db, 'video-0');
  assert.equal(r.status, 'completed'); assert.equal(r.metadata.storedVideo, true);
  assert.equal(x.rows[0].output_url, '/api/public/video/video-0');
});
test('temporary archival failure retains the original job for safe read recovery', async () => {
  const x = setup({ archiveError: new Error('storage interrupted') });
  const r = await x.refreshVideoJob(x.db, 'video-0');
  assert.equal(r.status, 'processing'); assert.equal(x.calls.starts, 0);
});
test('terminal archival denial stops background retries without another paid job', async () => {
  const x = setup({ archiveError: Object.assign(new Error('denied'), { httpStatus: 403 }) });
  assert.equal((await x.refreshVideoJob(x.db, 'video-0')).status, 'failed');
  await x.refreshVideoJob(x.db, 'video-0'); assert.equal(x.calls.polls, 1); assert.equal(x.calls.starts, 0);
});
test('each fresh user request spends credits, including an explicit retry', async () => {
  const x = setup();
  for (let i = 0; i < 2; i++) await x.startVideoJob({ prompt: 'test' }, { supabase: x.db, userId: 'owner' });
  assert.equal(x.calls.spends, 2); assert.equal(x.calls.starts, 2);
});
test('a failed start refunds exactly the charged amount even if pricing changes in flight', async () => {
  const x = setup({ createError: new Error('provider rejected start') });
  const r = await x.startVideoJob({ prompt: 'test' }, { supabase: x.db, userId: 'owner' });
  assert.equal(r.ok, false); assert.equal(x.calls.chargedAmount, 60); assert.equal(x.calls.refundedAmount, 60);
  assert.equal(x.calls.starts, 1); assert.equal(x.calls.refunds, 1);
});
