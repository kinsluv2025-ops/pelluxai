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
function domainDb(initial = [], boxes = [], failWrites = false) {
  const rows = initial.map(row => ({ ...row }));
  const calls = [];
  const db = { from(table) {
    let filters = [], operation = 'read', payload;
    const chain = {
      select() { return chain; },
      match(values) { filters.push(row => Object.entries(values).every(([key,value]) => row[key] === value)); calls.push({table,values}); return chain; },
      eq(key,value) { filters.push(row => row[key] === value); return chain; },
      like(key,value) { filters.push(row => String(row[key]).startsWith(value.slice(0,-1))); return chain; },
      upsert(value) { operation='upsert'; payload=value; return chain; },
      delete() { operation='delete'; return chain; },
      then(resolve) {
        if (failWrites && operation !== 'read') return Promise.resolve(resolve({data:null,error:new Error('Write failed')}));
        const matches = row => filters.every(filter => filter(row));
        if (operation === 'upsert') {
          const index = rows.findIndex(row => ['project_id','account_id','config_key'].every(key => row[key] === payload[key]));
          if (index >= 0) rows[index]=payload; else rows.push(payload);
        }
        if (operation === 'delete') { for(let i=rows.length-1;i>=0;i--) if(matches(rows[i])) rows.splice(i,1); }
        return Promise.resolve(resolve({data:(table === 'app_mailboxes' ? boxes : rows).filter(matches),error:null}));
      }
    }; return chain;
  }};
  return {db,rows,calls};
}

describe('LuxMail list-only domain removal', () => {
  const row = (account, name) => ({project_id:'project-one',account_id:account,config_key:`mail_domain:${name}`,config_value:name});
  test('normalizes names and removes only this account entry without provider calls', async () => {
    const {manageUserDomains} = await import('./luxmail-management.server');
    const {db,rows} = domainDb([row('account-one','custom.example'),row('account-two','other.example')]);
    const original=globalThis.fetch;
    try {
      globalThis.fetch=async()=>{throw new Error('Removal must not call a provider');};
      expect(await manageUserDomains(db,'project-one','account-one','mail-domain-delete',{domain:' CUSTOM.EXAMPLE '},'unused')).toEqual({ok:true,domain:'custom.example'});
      expect(await manageUserDomains(db,'project-one','account-one','mail-domain-list',{},null)).toEqual({domains:[]});
      expect(rows).toContainEqual(row('account-two','other.example'));
    } finally {globalThis.fetch=original;}
  });
  test('another account cannot remove a domain it did not add', async () => {
    const {removeDomainFromList}=await import('./luxmail-management.server');
    const {db,rows}=domainDb([row('account-two','custom.example')]);
    expect((await removeDomainFromList(db,'project-one','account-one','custom.example')).error).toBe('This domain is not in your LuxMail list.');
    expect(rows).toEqual([row('account-two','custom.example')]);
  });
  test('admin removal stays removed when provider and mailbox lists are reloaded', async () => {
    const {manageMail}=await import('./luxmail-management.server');
    const boxes=[{project_id:'project-one',address:'hello@custom.example'}];
    const {db,rows}=domainDb([row('project-one','custom.example')],boxes);
    const original=globalThis.fetch;
    try {
      globalThis.fetch=async()=>Response.json({data:[{name:'custom.example'},{name:'other.example'}]});
      expect(await manageMail(db,'project-one','mail-domain-delete',{domain:'custom.example'},null)).toEqual({ok:true,domain:'custom.example'});
      expect(await manageMail(db,'project-one','mail-domain-list',{},'test-key')).toEqual({domains:['other.example']});
      expect(boxes[0].address).toBe('hello@custom.example');
      expect(rows.some(row => row.config_key==='mail_domain_removed:custom.example')).toBe(true);
    } finally {globalThis.fetch=original;}
  });
  test('adding a removed domain again restores the list entry', async () => {
    const {manageMail}=await import('./luxmail-management.server');
    const {db}=domainDb([row('project-one','custom.example')]);
    const original=globalThis.fetch;
    try {
      globalThis.fetch=async input=>Response.json(new URL(String(input)).pathname==='/domains' ? {data:[{id:'domain-test',name:'custom.example'}]} : {status:'verified',records:[]});
      await manageMail(db,'project-one','mail-domain-delete',{domain:'custom.example'},null);
      expect((await manageMail(db,'project-one','mail-domain-save',{domain:'custom.example'},'test-key')).ok).toBe(true);
      expect(await manageMail(db,'project-one','mail-domain-list',{},null)).toEqual({domains:['custom.example']});
    } finally {globalThis.fetch=original;}
  });
  test('invalid names and failed writes never announce removal', async () => {
    const {removeDomainFromList}=await import('./luxmail-management.server');
    const {db,rows}=domainDb([row('account-one','custom.example')],[],true);
    expect((await removeDomainFromList(db,'project-one','account-one','not a domain')).error).toBe('Enter a valid domain name.');
    await expect(removeDomainFromList(db,'project-one','account-one','custom.example')).rejects.toThrow('Write failed');
    expect(rows).toEqual([row('account-one','custom.example')]);
  });
});
