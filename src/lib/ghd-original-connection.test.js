import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const controls = readFileSync('src/project-templates/ghd-original-controls.tsx.txt', 'utf8');
function setup(confirm = false, response = { data: { running: false }, error: null }, guard = { ok: true, body: { stopped: true } }, token = 'a.b.c') {
  const calls = [], effects = [], updates = [], runningUpdates = [], guardCalls = [];
  let stateIndex = 0;
  const source = controls.replace(/^import .*;\n/gm, '').replace('export default function', 'function');
  const code = transformSync(source, { loader: 'tsx', jsxFactory: 'h' }).code;
  const render = runInNewContext(code + '\nOriginalBotControls', {
    h: (tag, props, ...children) => ({ tag, props, children }),
    useState: value => {
      const index = stateIndex++;
      return [value, next => { updates.push(next); if (index === 0) runningUpdates.push(next); }];
    },
    useRef: current => ({ current }), useEffect: fn => effects.push(fn),
    supabase: { functions: { invoke: async name => { calls.push(name); return response; } }, auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) } },
    fetch: async (url, init) => { guardCalls.push({ url, init }); if (!guard) throw new Error('offline'); return { ok: guard.ok, json: async () => guard.body }; },
    Date, JSON,
    window: { confirm: () => confirm }, Button: 'button', Card: 'card', CardContent: 'content',
    CardDescription: 'description', CardHeader: 'header', CardTitle: 'title',
  });
  const buttons = [];
  function walk(node) { if (!node || typeof node !== 'object') return; if (node.tag === 'button') buttons.push(node); node.children.forEach(walk); }
  walk(render());
  return { calls, effects, updates, runningUpdates, buttons, guardCalls };
}
describe('Giftedone original connection', () => {
  it('reads status on opening without starting either trader', async () => {
    const s = setup(); s.effects.forEach(fn => fn());
    await Promise.resolve(); await Promise.resolve();
    expect(s.calls).toEqual(['bot-control/status']);
  });
  it('does not start real trading without explicit confirmation', async () => {
    const s = setup(false); await s.buttons[1].props.onClick();
    expect(s.calls).toEqual([]);
  });
  it('sends confirmed starts only to the original function', async () => {
    const s = setup(true, { data: { running: true }, error: null });
    await s.buttons[1].props.onClick();
    expect(s.calls).toEqual(['bot-control/start']);
  });
  it('prevents duplicate clicks from starting twice', async () => {
    const s = setup(true, { data: { running: true }, error: null });
    await Promise.all([s.buttons[1].props.onClick(), s.buttons[1].props.onClick()]);
    expect(s.calls).toEqual(['bot-control/start']);
  });
  it('does not claim success when the original function rejects a change', async () => {
    const s = setup(true, { data: null, error: new Error('Unauthorized') });
    await s.buttons[1].props.onClick();
    expect(s.runningUpdates).toEqual([]);
    expect(s.updates).toContain('The original service did not confirm this change. Refresh status before trying again.');
  });
  const blocked = 'Could not confirm the Pellux bot is stopped. Starting is blocked until this check passes.';
  it('asks Pellux to confirm its bot is stopped before starting, using the original sign-in', async () => {
    const s = setup(true, { data: { running: true }, error: null });
    await s.buttons[1].props.onClick();
    expect(s.guardCalls).toHaveLength(1);
    expect(s.guardCalls[0].url).toContain('/api/public/project-runner-guard/251ad423-3c6b-4c0d-9bb1-20a19ad38453');
    expect(JSON.parse(s.guardCalls[0].init.body)).toEqual({ token: 'a.b.c' });
    expect(s.updates).toContain('stopped');
  });
  it('never starts the original bot while the Pellux bot is still on', async () => {
    const s = setup(true, { data: { running: true }, error: null }, { ok: true, body: { stopped: false } });
    await s.buttons[1].props.onClick();
    expect(s.calls).toEqual([]);
    expect(s.updates).toContain('running');
    expect(s.updates).toContain(blocked);
  });
  it('never starts the original bot when the Pellux check cannot be completed', async () => {
    for (const s of [setup(true, undefined, null), setup(true, undefined, { ok: false, body: { error: 'Sign in first' } }), setup(true, undefined, undefined, '')]) {
      await s.buttons[1].props.onClick();
      expect(s.calls).toEqual([]);
      expect(s.updates).toContain(blocked);
    }
  });
  it('still lets the original bot be stopped without the Pellux check', async () => {
    const s = setup(true, { data: { running: false }, error: null }, null);
    await s.buttons[2].props.onClick();
    expect(s.calls).toEqual(['bot-control/stop']);
  });
});
