import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';

const raw = readFileSync('src/project-templates/ghd-order-diagnosis.tsx.txt', 'utf8');
const source = raw.replace(/^import .*;\n/gm, '').replaceAll('export default function', 'function').replaceAll('export ', '');
const code = transformSync(source, { loader: 'tsx', jsxFactory: 'h', jsxFragment: 'Fragment' }).code;
const { explainStatus, diagnoseRuns, readRuns, readFailureReason, STALE_MS } = runInNewContext(code + '\n({ explainStatus, diagnoseRuns, readRuns, readFailureReason, STALE_MS })');
const NOW = Date.parse('2026-12-25T14:30:00Z');
const at = (minutesAgo, status) => ({ timestamp: new Date(NOW - minutesAgo * 60000).toISOString(), status });

describe('Giftedone "Why no orders" check', () => {
  it('only reads run records: no bot function, write, or order call exists in the card', () => {
    expect(raw).not.toMatch(/functions\.invoke|\.upsert\(|\.insert\(|\.update\(|\.delete\(|\.rpc\(|fetch\(/);
  });
  it('reads only the signed-in account and refuses without one', async () => {
    const calls = [];
    const q = { select: c => (calls.push(c), q), eq: (k, v) => (calls.push([k, v]), q), order: () => q, limit: async n => (calls.push(n), { data: [at(1, 'placed: 1b+1s')], error: null }) };
    const client = { from: t => (calls.push(t), q) };
    expect(await readRuns(client, 'me')).toHaveLength(1);
    expect(calls).toEqual(['bot_stats', 'timestamp, status', ['user_id', 'me'], 30]);
    await expect(readRuns(client, '')).rejects.toThrow('Sign in');
  });
  it('reports a failed read instead of guessing', async () => {
    const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: null, error: {} }) };
    await expect(readRuns({ from: () => q }, 'me')).rejects.toThrow('Nothing was changed');
  });
  it('names why a read failed without echoing the service message', async () => {
    expect(readFailureReason({ code: '57014', message: 'canceling statement due to statement timeout' })).toContain('too long');
    expect(readFailureReason({ code: 'PGRST301', message: 'JWT expired' })).toContain('sign-in has expired');
    expect(readFailureReason({ code: '42501', message: 'permission denied' })).toContain('does not allow');
    expect(readFailureReason({ code: '42703', message: 'column bot_stats.user_id does not exist' })).toContain('stored differently');
    expect(readFailureReason({ message: 'TypeError: Load failed' })).toContain('could not reach');
    expect(readFailureReason(null)).toContain('without a list');
    const secret = readFailureReason({ code: 'XX000', message: 'secret-value-123' });
    expect(secret).toContain('XX000'); expect(secret).not.toContain('secret-value-123');
    expect(readFailureReason({ code: '<script>', message: 'x' })).not.toContain('<');
    const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: null, error: { code: '57014', message: 'timeout' } }) };
    await expect(readRuns({ from: () => q }, 'me')).rejects.toThrow(/code 57014.*Nothing was changed/);
  });
  it('says orders were sent when the last run placed them', () => {
    const r = diagnoseRuns([at(1, 'placed: 3b+3s'), at(2, 'error: none_placed')], NOW);
    expect(r.tone).toBe('ok'); expect(r.placed).toBe(1); expect(r.checked).toBe(2);
  });
  it('flags a bot that is marked running but is no longer being run', () => {
    const r = diagnoseRuns([at(42, 'placed: 3b+3s')], NOW);
    expect(r.tone).toBe('error'); expect(r.title).toContain('42 minutes'); expect(r.steps.join(' ')).toContain('timer');
    expect(diagnoseRuns([at(STALE_MS / 60000, 'placed: 1b+1s')], NOW).tone).toBe('ok');
  });
  it('flags an account with no recorded runs', () => {
    for (const rows of [[], null, [{ timestamp: 'nonsense', status: 'placed: 1b+1s' }]]) expect(diagnoseRuns(rows, NOW).title).toContain('No bot runs');
  });
  it('uses the newest run even when rows arrive out of order', () => {
    expect(diagnoseRuns([at(3, 'placed: 1b+1s'), at(1, 'error: missing_api_keys')], NOW).title).toContain('No LBank API key');
  });
  it('names the cause for each message the original bot records', () => {
    const cases = [
      ['error: buy_skip: underfunded, need 7.1 usdt (exchange minimum), have 0.4; sell_skip: underfunded, need 7854550 ghd (exchange minimum), have 10', 'Not enough free balance for buy and sell'],
      ['error: buy#1: {"result":"false","error_code":10022,"msg":"API Key permission denied"}', 'rejected the API key'],
      ['error: sell#1: {"result":false,"error_code":10126}', 'code 10126'],
      ['error: ticker_10008: public ticker hidden for ghd_usdt.', 'did not return a price'],
      ['skip: max_order 1 too small for min_notional 2 USDT at price 0.0000009', 'order size settings'],
      ['skip: qty rounded to 0 (qtyDecimals=0, desired=0.1)', 'order size settings'],
      ['drop_trigger_pause 4.00%', 'Price-drop protection'],
      ['error: tick_exception: proxy closed the connection', 'failed before any order'],
      ['error: none_placed', 'without sending any order'],
      ['placed: 1b+0s | sell#1: {"error_code":10016}', 'refused others'],
      ['something new', 'does not recognise'],
    ];
    for (const [status, title] of cases) expect(explainStatus(status).title, status).toContain(title);
  });
  it('never calls a refused or skipped run a success', () => {
    for (const status of ['error: none_placed', 'placed: 1b+0s | sell_skip: underfunded, need 1 ghd, have 0', 'skip: invalid price 0', '', undefined]) expect(explainStatus(status).tone).not.toBe('ok');
  });
});
