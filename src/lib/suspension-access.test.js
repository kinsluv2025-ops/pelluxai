import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { activeRoleRows } from './role-issuer.server';
import { checkAppAdmin } from './app-admin.server';
import { manageUserDomains } from './luxmail-management.server';

function profiles(suspendedIds) {
  return { from: () => ({ select() { return this; }, in(_c, ids) { this.ids = ids; return this; }, eq() { return Promise.resolve({ data: this.ids.filter((id) => suspendedIds.includes(id)).map((id) => ({ id })), error: null }); } }) };
}

describe('roles from a suspended issuer', () => {
  const rows = [{ role: 'ADMIN', created_by: 'issuer' }];
  it('do not count while the issuer is suspended', async () => {
    expect(await activeRoleRows(profiles(['issuer']), 'invitee', rows)).toEqual([]);
  });
  it('count while the issuer is active, and for self-held or unattributed roles', async () => {
    expect(await activeRoleRows(profiles([]), 'invitee', rows)).toEqual(rows);
    const own = [{ role: 'SUPER_ADMIN', created_by: null }, { role: 'ADMIN', created_by: 'me' }];
    expect(await activeRoleRows(profiles(['me']), 'me', own)).toEqual(own);
  });
  it('fails closed when the issuer check cannot run', async () => {
    const broken = { from: () => ({ select() { return this; }, in() { return this; }, eq: async () => ({ data: null, error: { message: 'x' } }) }) };
    await expect(activeRoleRows(broken, 'invitee', rows)).rejects.toThrow();
  });
  it('is applied by live-room access, Admin and the database helpers', () => {
    expect(readFileSync('src/lib/livekit.server.ts', 'utf8')).toContain('activeRoleRows(supabaseAdmin, userId');
    expect(readFileSync('src/lib/admin.functions.ts', 'utf8')).toContain('activeRoleRows(db, userId');
    const sql = readFileSync('drizzle/migrations/0088_suspended_issuer_roles_and_free_fix_day.sql', 'utf8');
    expect(sql.match(/p\.id = r\.created_by and p\.id <> r\.user_id and p\.suspended/g)).toHaveLength(2);
  });
});

describe('suspended app owner', () => {
  function db(suspended) {
    return {
      from(table) {
        const data = table === 'project_accounts' ? { email: 'owner@example.com', email_verified: true } : table === 'projects' ? { user_id: 'owner' } : { suspended };
        return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data }) };
      },
      auth: { admin: { getUserById: async () => ({ data: { user: { email: 'owner@example.com' } } }) } },
    };
  }
  it('keeps owner Admin for an active owner', async () => { expect(await checkAppAdmin(db(false), 'p', 'a')).toBe(true); });
  it('loses owner Admin (and so the private mailbox) once suspended', async () => { expect(await checkAppAdmin(db(true), 'p', 'a')).toBe(false); });
});

describe('sending domains', () => {
  it('cannot be added by ordinary accounts of other apps, and never reach the email provider', async () => {
    const calls = [];
    const original = globalThis.fetch;
    globalThis.fetch = async (...a) => { calls.push(a); return new Response('{}'); };
    const q = { select() { return this; }, match() { return this; }, eq() { return this; }, neq() { return this; }, like() { return Promise.resolve({ data: [], error: null }); }, limit: async () => ({ data: [] }), maybeSingle: async () => ({ data: null }) };
    try {
      const r = await manageUserDomains({ from: () => q }, 'some-other-project', 'account', 'mail-domain-save', { domain: 'victim.example' }, 're_key');
      expect(r).toEqual({ error: 'Only the app owner can add sending domains.' });
      expect(calls).toHaveLength(0);
    } finally { globalThis.fetch = original; }
  });
});

describe('banner click reports', () => {
  it('are accepted only from the opaque banner frame', () => {
    const source = readFileSync('src/project-templates/vibesave/ad-placements.tsx.txt', 'utf8');
    expect(source).toContain("if (event.origin !== 'null' || event.source !== frame.contentWindow || event.data?.displayId !== displayId) return;");
  });
});
