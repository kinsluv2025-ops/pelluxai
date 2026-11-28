import { describe, test, expect } from 'bun:test';
import { dnsMatches, saveAlias, deleteAlias, mailLogs } from './luxmail-management.server';

function mockDb(rows = {}) {
  const calls = [];
  const db = { from(table) { let chain; chain = new Proxy({}, { get(_, op) { if (op === 'then') return (resolve) => resolve({ data: rows[table] ?? [], error: null }); return (...args) => { calls.push({ table, op, args }); if (op === 'maybeSingle') return Promise.resolve({ data: (rows[table] ?? [])[0] ?? null, error: null }); return chain; }; } }); return chain; } };
  return { db, calls };
}
describe('LuxMail live management', () => {
  test('MX verification requires both matching target and priority', () => {
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['10 receive.forge.rmta.net.'], 10)).toBe(true);
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['20 receive.forge.rmta.net.'], 10)).toBe(false);
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['10 wrong.example.'], 10)).toBe(false);
  });
  test('TXT verification requires the real record value', () => {
    expect(dnsMatches('TXT', 'v=spf1 include:amazonses.com ~all', ['"v=spf1 " "include:amazonses.com ~all"'])).toBe(true);
    expect(dnsMatches('TXT', 'v=spf1 include:amazonses.com ~all', ['"v=spf1 -all"'])).toBe(false);
  });
  test('aliases cannot route to another project mailbox', async () => {
    const { db, calls } = mockDb();
    expect((await saveAlias(db, 'project-one', { address: 'support@inbox.pelluxai.com', mailboxId: '11111111-1111-4111-8111-111111111111' })).error).toBe('Choose an active mailbox in this project.');
    expect(calls.some(c => c.op === 'eq' && c.args[0] === 'project_id' && c.args[1] === 'project-one')).toBe(true);
    expect(calls.some(c => c.op === 'upsert')).toBe(false);
  });
  test('aliases are restricted to the configured receiving domain', async () => {
    const { db, calls } = mockDb();
    expect((await saveAlias(db, 'project-one', { address: 'support@other.example', mailboxId: '11111111-1111-4111-8111-111111111111' })).error).toBe('Receiving aliases currently use @inbox.pelluxai.com.');
    expect(calls.length).toBe(0);
  });
  test('deleting an alias stays scoped to the project', async () => {
    const { db, calls } = mockDb(); await deleteAlias(db, 'project-one', 'support@inbox.pelluxai.com');
    expect(calls.find(c => c.op === 'match')?.args[0]).toEqual({ project_id: 'project-one', account_id: 'project-one', config_key: 'mail_alias:support@inbox.pelluxai.com' });
  });
  test('outbound logs say accepted, never falsely delivered', async () => {
    const { db } = mockDb({ app_mailboxes: [{ id: 'box-one', address: 'hello@pelluxai.com' }], app_mailbox_messages: [{ id: 'message-one', direction: 'out', from_addr: 'hello@pelluxai.com', to_addr: 'recipient@example.com', subject: 'Test', created_at: '2026-11-28T23:00:00Z' }] });
    expect((await mailLogs(db, 'project-one'))[0]?.status).toBe('accepted');
  });
});