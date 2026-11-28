import { describe, test, expect } from 'bun:test';
import { dnsMatches, dnsSummary, domainRecords, saveAlias, deleteAlias, mailLogs } from './luxmail-management.server';

function mockDb(rows = {}) {
  const calls = [];
  const db = { from(table) { let chain; chain = new Proxy({}, { get(_, op) { if (op === 'then') return (resolve) => resolve({ data: rows[table] ?? [], error: null }); return (...args) => { calls.push({ table, op, args }); if (op === 'maybeSingle') return Promise.resolve({ data: (rows[table] ?? [])[0] ?? null, error: null }); return chain; }; } }); return chain; } };
  return { db, calls };
}
describe('LuxMail live management', () => {
  test('each DNS kind reflects its own lookup, not provider status', () => {
    expect(dnsSummary([{type:'MX',host:'send',value:'mx.example.com',status:'verified'}, {type:'TXT',host:'send',value:'v=spf1 -all',status:'missing'}, {type:'TXT',host:'resend._domainkey',value:'p=test',status:'unavailable'}])).toEqual({mx:'verified',spf:'missing',dkim:'unavailable'});
    expect(dnsSummary([])).toEqual({mx:'not-configured',spf:'not-configured',dkim:'not-configured'});
  });
  test('custom domains without provider setup still get fresh MX/SPF lookups, never invented DKIM', async () => {
    const original = globalThis.fetch; const names = [];
    try {
      globalThis.fetch = async (input) => { const url = new URL(String(input)); names.push(url.searchParams.get('name')); return Response.json({Status:0,Answer:[{type:url.searchParams.get('type') === 'MX' ? 15 : 16,data:url.searchParams.get('type') === 'MX' ? '10 mail.custom.example.' : '"v=spf1 -all"'}]}); };
      const result = await domainRecords('custom.example', null);
      expect(names).toEqual(['custom.example','custom.example']);
      expect(result.summary).toEqual({mx:'verified',spf:'verified',dkim:'not-configured'});
    } finally { globalThis.fetch = original; }
  });
  test('MX verification requires both matching target and priority', () => {
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['10 receive.forge.rmta.net.'], 10)).toBe(true);
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['20 receive.forge.rmta.net.'], 10)).toBe(false);
    expect(dnsMatches('MX', 'receive.forge.rmta.net', ['10 wrong.example.'], 10)).toBe(false);
  });
  test('connected custom domains resolve exact provider hosts again on every verification', async () => {
    const original = globalThis.fetch; const lookups = []; let dkimPublished = false;
    try {
      globalThis.fetch = async (input) => {
        const url = new URL(String(input));
        if (url.hostname === 'api.resend.com') return Response.json(url.pathname === '/domains' ? {data:[{id:'domain-test',name:'custom.example'}]} : {status:'verified',records:[{type:'MX',name:'send',value:'mx.example.com',priority:10},{type:'TXT',name:'send',value:'v=spf1 -all'},{type:'TXT',name:'unique._domainkey.custom.example',value:'p=test'}]});
        const host = url.searchParams.get('name'); lookups.push(host);
        return Response.json({Status:0,Answer:host?.startsWith('unique.') ? (dkimPublished ? [{type:16,data:'"p=test"'}] : []) : [{type:url.searchParams.get('type') === 'MX' ? 15 : 16,data:url.searchParams.get('type') === 'MX' ? '10 mx.example.com.' : '"v=spf1 -all"'}]});
      };
      expect((await domainRecords('custom.example','test-key')).summary).toEqual({mx:'verified',spf:'verified',dkim:'missing'});
      dkimPublished = true;
      expect((await domainRecords('custom.example','test-key')).summary).toEqual({mx:'verified',spf:'verified',dkim:'verified'});
      expect(lookups).toEqual(['send.custom.example','send.custom.example','unique._domainkey.custom.example','send.custom.example','send.custom.example','unique._domainkey.custom.example']);
    } finally { globalThis.fetch = original; }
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