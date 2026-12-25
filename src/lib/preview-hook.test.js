import { describe, expect, it } from 'vitest';
import { previewHook } from './preview-hook';

// Runs the frame's script against stand-in browser objects and returns what it did.
function run(parentOrigin) {
  const listeners = { message: [] };
  const posted = [];
  const parent = { postMessage: m => posted.push(m) };
  const style = { cursor: '' };
  const win = { addEventListener: (t, fn) => { (listeners[t] ||= []).push(fn); } };
  const doc = { addEventListener() {}, documentElement: { style }, body: null, createElement: () => ({ style: {} }) };
  const quiet = { log() {}, info() {}, warn() {}, error() {} };
  const code = previewHook(parentOrigin).replace(/^<script>/, '').replace(/<\/script>$/, '');
  new Function('window', 'document', 'parent', 'console', code)(win, doc, parent, quiet);
  const send = (source, origin, data) => listeners.message.forEach(fn => fn({ source, origin, data }));
  return { parent, posted, style, send };
}

describe('project preview frame only obeys the workspace page', () => {
  const HOME = 'https://pelluxai.com';
  it('turns the inspector on for the workspace page', () => {
    const f = run(HOME);
    f.send(f.parent, HOME, { type: 'pellux-inspect', on: true });
    expect(f.style.cursor).toBe('crosshair');
  });
  it('ignores an inspector message from a page at another address, even when that page embeds the frame', () => {
    const f = run(HOME);
    f.send(f.parent, 'https://evil.example', { type: 'pellux-inspect', on: true });
    expect(f.style.cursor).toBe('');
  });
  it('ignores a console command from another address and from another window', () => {
    const f = run(HOME);
    globalThis.__hookRan = 0;
    f.send(f.parent, 'https://evil.example', { type: 'pellux-console-run', code: 'globalThis.__hookRan=1' });
    f.send({}, HOME, { type: 'pellux-console-run', code: 'globalThis.__hookRan=1' });
    expect(globalThis.__hookRan).toBe(0);
    f.send(f.parent, HOME, { type: 'pellux-console-run', code: 'globalThis.__hookRan=2' });
    expect(globalThis.__hookRan).toBe(2);
  });
  it('obeys nobody when the workspace address is unknown', () => {
    const f = run('');
    f.send(f.parent, '', { type: 'pellux-inspect', on: true });
    f.send(f.parent, 'null', { type: 'pellux-inspect', on: true });
    expect(f.style.cursor).toBe('');
  });
});
