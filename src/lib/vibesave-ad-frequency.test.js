import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { createRequire } from 'node:module';
const source = readFileSync(new URL('../project-templates/vibesave/ad-placements.tsx.txt', import.meta.url), 'utf8');
const helper = source.slice(source.indexOf('export function claimAdDisplay'), source.indexOf('/** Runs each'));
const code = ts.transpileModule(helper, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {};
new Function('exports', 'require', code)(exports, createRequire(import.meta.url));
const { claimAdDisplay, claimSessionAdDisplay } = exports;
const now = 1700000000000;
const storage = () => { const data = new Map(); return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }; };
describe('VibeSave six-hour banner cap', () => {
  it('shows first visit, suppresses revisits until six hours, then permits again', () => {
    const store = storage();
    expect(claimAdDisplay(store, 'banner', 6, now)).toBe(true);
    expect(claimAdDisplay(store, 'banner', 6, now + 1)).toBe(false);
    expect(claimAdDisplay(store, 'banner', 6, now + 6 * 3600000 - 1)).toBe(false);
    expect(claimAdDisplay(store, 'banner', 6, now + 6 * 3600000)).toBe(true);
  });
  it('caps each added banner independently', () => { const store = storage(); expect(claimAdDisplay(store, 'one', 6, now)).toBe(true); expect(claimAdDisplay(store, 'two', 6, now)).toBe(true); expect(claimAdDisplay(store, 'one', 6, now)).toBe(false); });
  it('fails closed when timestamp storage is blocked', () => { expect(claimAdDisplay({ getItem() { throw Error('blocked'); } }, 'banner', 6, now)).toBe(false); });
  it('keeps uncapped ads unchanged', () => { const store = storage(); expect(claimAdDisplay(store, 'banner', 0, now)).toBe(true); expect(claimAdDisplay(store, 'banner', 0, now)).toBe(true); });
});
describe('VibeSave once-per-session cap', () => {
  it('allows once in a session, blocks repeats in the same session, and allows a new session', () => {
    const firstSession = storage();
    expect(claimSessionAdDisplay(firstSession, 'adsterra-popunder')).toBe(true);
    expect(claimSessionAdDisplay(firstSession, 'adsterra-popunder')).toBe(false);
    const nextSession = storage();
    expect(claimSessionAdDisplay(nextSession, 'adsterra-popunder')).toBe(true);
  });
  it('caps each network independently and fails closed when session storage is blocked', () => {
    const store = storage();
    expect(claimSessionAdDisplay(store, 'adsterra-popunder')).toBe(true);
    expect(claimSessionAdDisplay(store, 'adsterra-socialbar')).toBe(true);
    expect(claimSessionAdDisplay({ getItem() { throw Error('blocked'); } }, 'adsterra-popunder')).toBe(false);
  });
});
