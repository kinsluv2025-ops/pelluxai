import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { confirmRunnerStopped, connectedToOutsideService, outsideAccount, outsideUserId, isProjectOwnerAccount, ownsOutsideService, readRunnerState } from './bot-delegation.server';

const original = readFileSync('src/project-templates/ghd-original-client.ts.txt', 'utf8');
// Minimal stand-in for the two tables the guard touches.
function fakeDb(config) {
  const stats = [];
  const matches = (row, m) => Object.entries(m).every(([k, v]) => row[k] === v);
  return {
    stats, config,
    from(table) {
      return {
        update(patch) { return { match(m) { return { select: async () => { const hit = config.filter(r => matches(r, m)); hit.forEach(r => Object.assign(r, patch)); return { data: hit.map(r => ({ account_id: r.account_id })), error: null }; } }; } }; },
        select() { return { match: async m => ({ data: config.filter(r => matches(r, m)), error: null }) }; },
        insert: async row => { if (table === 'project_fn_stats') stats.push(row); return { error: null }; },
      };
    },
  };
}
const row = (project_id, account_id, config_key, config_value) => ({ project_id, account_id, config_key, config_value });

describe('Pellux bot stays stopped while an app uses its original service', () => {
  it('recognises the original-service connection and not the Pellux one', () => {
    expect(connectedToOutsideService(original)).toBe(true);
    expect(connectedToOutsideService('const BASE="https://pelluxai.com"; window.PelluxAuth; script.src=BASE+"/pellux-auth.js"')).toBe(false);
    expect(connectedToOutsideService(null)).toBe(false);
    expect(connectedToOutsideService('')).toBe(false);
  });
  it('switches off a runner that was left on, records why, and leaves other projects and keys alone', async () => {
    const db = fakeDb([row('p1', 'a1', 'is_running', 'true'), row('p1', 'a1', 'lbank_api_key', 'KEY'), row('p1', 'a1', 'last_cloud_tick', '2026-12-19T14:17:00Z'), row('p2', 'a2', 'is_running', 'true')]);
    const r = await confirmRunnerStopped(db, 'p1');
    expect(r).toEqual({ stopped: true, stoppedNow: 1, lastRun: '2026-12-19T14:17:00Z' });
    expect(db.config.find(c => c.project_id === 'p1' && c.config_key === 'is_running').config_value).toBe('false');
    expect(db.config.find(c => c.config_key === 'lbank_api_key').config_value).toBe('KEY');
    expect(db.config.find(c => c.project_id === 'p2').config_value).toBe('true');
    expect(db.stats).toEqual([{ project_id: 'p1', account_id: 'a1', kind: 'stop', data: { reason: 'original_service_connected' } }]);
  });
  it('confirms an already stopped runner without logging a new stop', async () => {
    const db = fakeDb([row('p1', 'a1', 'is_running', 'false')]);
    expect(await confirmRunnerStopped(db, 'p1')).toEqual({ stopped: true, stoppedNow: 0, lastRun: null });
    expect(db.stats).toEqual([]);
  });
  it('lets a signed-in account stop only its own runner, never another account\'s', async () => {
    const db = fakeDb([row('p1', 'a1', 'is_running', 'true'), row('p1', 'a2', 'is_running', 'true')]);
    const r = await confirmRunnerStopped(db, 'p1', 'a1');
    expect(r.stoppedNow).toBe(1);
    expect(r.stopped).toBe(false);
    expect(db.config.find(c => c.account_id === 'a2').config_value).toBe('true');
    expect(db.stats.map(s => s.account_id)).toEqual(['a1']);
  });
  it('reports the runner state to an outside caller without changing or logging anything', async () => {
    const db = fakeDb([row('p1', 'a1', 'is_running', 'true')]);
    expect(await readRunnerState(db, 'p1')).toEqual({ stopped: false, stoppedNow: 0, lastRun: null });
    expect(db.config[0].config_value).toBe('true');
    expect(db.stats).toEqual([]);
  });
  it('accepts only a sign-in the original service confirms', async () => {
    const backend = { url: 'https://x.supabase.co', key: 'k' };
    const ok = async () => ({ ok: true, json: async () => ({ id: '11111111-2222-3333-4444-555555555555' }) });
    expect(await outsideUserId(backend, 'a.b.c', ok)).toBe('11111111-2222-3333-4444-555555555555');
    expect(await outsideUserId(backend, 'a.b.c', async () => ({ ok: false, json: async () => ({}) }))).toBeNull();
    expect(await outsideUserId(backend, 'not-a-token', ok)).toBeNull();
  });
  it('tells the bot status only to the project owner, never to another account of the outside service', async () => {
    const backend = { url: 'https://x.supabase.co', key: 'k' };
    const as = user => async () => ({ ok: true, json: async () => ({ id: '11111111-2222-3333-4444-555555555555', ...user }) });
    const owner = await outsideAccount(backend, 'a.b.c', as({ email: 'Owner@Example.com', email_confirmed_at: '2026-01-01' }));
    const stranger = await outsideAccount(backend, 'a.b.c', as({ email: 'someone@else.com', email_confirmed_at: '2026-01-01' }));
    const unconfirmed = await outsideAccount(backend, 'a.b.c', as({ email: 'owner@example.com' }));
    expect(isProjectOwnerAccount(owner, 'owner@example.com')).toBe(true);
    expect(isProjectOwnerAccount(stranger, 'owner@example.com')).toBe(false);
    expect(isProjectOwnerAccount(unconfirmed, 'owner@example.com')).toBe(false);
    expect(isProjectOwnerAccount(owner, null)).toBe(false);
    expect(isProjectOwnerAccount(null, 'owner@example.com')).toBe(false);
    expect(isProjectOwnerAccount(await outsideAccount(backend, 'a.b.c', as({ email_confirmed_at: '2026-01-01' })), '')).toBe(false);
  });
});

describe('a duplicate does not own the original service', () => {
  const KEY = 'k'.repeat(40);
  const env = host => `VITE_SUPABASE_URL="https://${host}.supabase.co"\nVITE_SUPABASE_PUBLISHABLE_KEY="${KEY}"\n`;
  const backend = host => ({ url: `https://${host}.supabase.co`, key: KEY });
  // Stand-in for the two reads: other projects' .env files, then creation times.
  function db(files, projects) {
    return { from(table) {
      if (table === 'project_files') return { select: () => ({ eq: () => ({ ilike: (_c, pat) => ({ neq: (_k, id) => ({ limit: async () => ({ data: files.filter(f => f.project_id !== id && f.content.toLowerCase().includes(pat.replaceAll('%', ''))), error: null }) }) }) }) }) };
      return { select: () => ({ in: async (_k, ids) => ({ data: projects.filter(p => ids.includes(p.id)), error: null }) }) };
    } };
  }
  const projects = [{ id: 'orig', created_at: '2026-12-01T00:00:00Z' }, { id: 'copy', created_at: '2026-12-25T00:00:00Z' }];
  it('answers false for a copy that still uses the original address, true for the original', async () => {
    const d = db([{ project_id: 'orig', content: env('abc') }, { project_id: 'copy', content: env('abc') }], projects);
    expect(await ownsOutsideService(d, 'copy', backend('abc'))).toBe(false);
    expect(await ownsOutsideService(d, 'orig', backend('abc'))).toBe(true);
  });
  it('answers true once the copy is connected to a different service', async () => {
    const d = db([{ project_id: 'orig', content: env('abc') }, { project_id: 'copy', content: env('xyz') }], projects);
    expect(await ownsOutsideService(d, 'copy', backend('xyz'))).toBe(true);
  });
  it('is not fooled by a longer address that merely contains the same name', async () => {
    const d = db([{ project_id: 'orig', content: env('abc-2') }], projects);
    expect(await ownsOutsideService(d, 'copy', backend('abc'))).toBe(true);
  });
  it('fails closed when the copy itself cannot be found', async () => {
    const d = db([{ project_id: 'orig', content: env('abc') }], [projects[0]]);
    expect(await ownsOutsideService(d, 'copy', backend('abc'))).toBe(false);
  });
});
