import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const source = readFileSync('src/project-templates/ghd-order-limits.tsx.txt', 'utf8').replace(/^import .*;\n/gm, '').replaceAll('export default function', 'function').replaceAll('export ', '');
const code = transformSync(source, { loader: 'tsx', jsxFactory: 'h', jsxFragment: 'Fragment' }).code;
const { LIMIT_DEFAULTS, validateLimits, persistLimits } = runInNewContext(code + '\n({ LIMIT_DEFAULTS, validateLimits, persistLimits })');
const valid = { ...LIMIT_DEFAULTS };
function client(response) {
  const calls = [];
  return { calls, from: table => { calls.push(table); return { upsert: (rows, options) => { calls.push({ rows, options }); return { select: async () => response ?? { data: rows, error: null } }; } }; } };
}
describe('Giftedone order limits', () => {
  it('accepts the original fallback values', () => expect(validateLimits(valid)).toBe(''));
  it('requires positive finite quantities', () => {
    for (const value of ['0', '-1', 'NaN', 'Infinity', '1e999', ' ', '0x10']) expect(validateLimits({ ...valid, qty: value })).not.toBe('');
  });
  it('rejects reversed quantity bounds', () => expect(validateLimits({ ...valid, min_order: '2', max_order: '1' })).toContain('cannot exceed'));
  it('requires target quantity within both bounds', () => {
    expect(validateLimits({ ...valid, qty: '0.0001' })).toContain('between');
    expect(validateLimits({ ...valid, qty: '2' })).toContain('between');
  });
  it('accepts equality at either quantity bound and scientific notation', () => {
    expect(validateLimits({ ...valid, qty: '1' })).toBe('');
    expect(validateLimits({ ...valid, qty: '1e-3' })).toBe('');
  });
  it('requires a minimum value of at least one USDT', () => {
    expect(validateLimits({ ...valid, min_notional: '0.99' })).toContain('at least 1 USDT');
    expect(validateLimits({ ...valid, min_notional: '1' })).toBe('');
  });
  it('requires a positive whole open-order cap', () => {
    expect(validateLimits({ ...valid, max_open_orders: '1.5' })).toContain('whole number');
    expect(validateLimits({ ...valid, max_open_orders: '0' })).not.toBe('');
  });
  it('requires a whole booking timeout of at least five seconds', () => {
    expect(validateLimits({ ...valid, booking_cancel_timeout_sec: '4' })).toContain('at least 5');
    expect(validateLimits({ ...valid, booking_cancel_timeout_sec: '5.5' })).toContain('whole number');
    expect(validateLimits({ ...valid, booking_cancel_timeout_sec: '5' })).toBe('');
  });
  it('rejects an invalid cancellation setting', () => expect(validateLimits({ ...valid, auto_cancel_booking: 'yes' })).not.toBe(''));
  it('saves only the seven limits to the signed-in account without touching keys or bot state', async () => {
    const c = client(); await persistLimits(c, 'original-account', { ...valid, is_running: 'true', lbank_api_key: 'fixture' });
    expect(c.calls[0]).toBe('bot_config');
    expect(c.calls[1].rows.map(row => row.config_key)).toEqual(Object.keys(valid));
    expect(c.calls[1].rows.every(row => row.user_id === 'original-account')).toBe(true);
  });
  it('does not write without an account or with invalid limits', async () => {
    const c = client(); await expect(persistLimits(c, '', valid)).rejects.toThrow('Sign in');
    await expect(persistLimits(c, 'original-account', { ...valid, min_order: '2' })).rejects.toThrow('cannot exceed');
    expect(c.calls).toEqual([]);
  });
  it('rejects failed, partial and mismatched saves rather than claiming success', async () => {
    for (const response of [{ data: null, error: {} }, { data: [], error: null }, { data: Object.keys(valid).map(config_key => ({ config_key, config_value: 'wrong' })), error: null }]) {
      await expect(persistLimits(client(response), 'original-account', valid)).rejects.toThrow('did not confirm all limits');
    }
  });
});