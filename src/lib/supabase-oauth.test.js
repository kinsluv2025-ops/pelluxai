import { describe, expect, it } from 'vitest';
import {
  approvedSupabaseProjects, cookieValue, publicSupabaseKey, supabaseAuthorizeUrl, supabaseGrant, supabaseProjectList,
  supabaseProjectUrl, supabaseRefAllowed,
} from './supabase-oauth';

const pub = 'sb_publishable_' + 'a'.repeat(24);
const anon = 'eyJ' + 'b'.repeat(40);

describe('Supabase account connection', () => {
  it('hands the browser the public key and never a secret one', () => {
    const keys = [
      { name: 'service_role', api_key: 'eyJ' + 's'.repeat(40) },
      { name: 'default', type: 'secret', api_key: 'sb_secret_' + 'x'.repeat(24) },
      { name: 'anon', api_key: anon },
      { name: 'default', type: 'publishable', api_key: pub },
    ];
    expect(publicSupabaseKey(keys)).toBe(pub);
    expect(publicSupabaseKey(keys.slice(0, 3))).toBe(anon);
    expect(publicSupabaseKey(keys.slice(0, 2))).toBeNull();
    expect(publicSupabaseKey([{ name: 'anon', type: 'secret', api_key: anon }])).toBeNull();
    expect(publicSupabaseKey({ api_key: pub })).toBeNull();
  });
  it('lists projects by reference, name and region only', () => {
    const list = supabaseProjectList([
      { id: 'abcdefghijklmnopqrst', name: ' Shop ', region: 'eu-west-1', database: { host: 'db.internal' }, organization_id: 'org' },
      { id: '../evil', name: 'bad' },
      null,
    ]);
    expect(list).toEqual([{ ref: 'abcdefghijklmnopqrst', name: 'Shop', region: 'eu-west-1' }]);
  });
  it('builds a project address only from a valid reference', () => {
    expect(supabaseProjectUrl('abcdefghijklmnopqrst')).toBe('https://abcdefghijklmnopqrst.supabase.co');
    expect(() => supabaseProjectUrl('evil.example.com/x')).toThrow();
  });
});


describe('Connect Supabase link', () => {
  const a = 'abcdefghijklmnopqrst';
  const b = 'bbbbbbbbbbbbbbbbbbbb';
  it('keeps only the projects the account approved when a list is given', () => {
    const all = [{ ref: a, name: 'A', region: '' }, { ref: b, name: 'B', region: '' }];
    expect(approvedSupabaseProjects(all, [a])).toEqual([all[0]]);
    expect(approvedSupabaseProjects(all, null)).toEqual(all);
    expect(approvedSupabaseProjects(all, [])).toEqual([]);
    expect(supabaseRefAllowed(b, [a])).toBe(false);
    expect(supabaseRefAllowed(b, null)).toBe(true);
    expect(supabaseRefAllowed('../evil', null)).toBe(false);
  });
  it('reads scope and the approved project list from the token reply', () => {
    expect(supabaseGrant({ scope: ' projects:read ', project_refs: [a, a, '../evil', 5] })).toEqual({ scope: 'projects:read', projectRefs: [a] });
    expect(supabaseGrant({ project_refs: 'all' })).toEqual({ scope: null, projectRefs: null });
    expect(supabaseGrant({ project_refs: ['../evil'] }).projectRefs).toEqual([]);
  });
  it('builds the Supabase approval address with PKCE', () => {
    const u = new URL(supabaseAuthorizeUrl({ clientId: 'cid', redirectUri: 'https://pelluxai.com/api/supabase/callback', state: 'st', challenge: 'ch' }));
    expect(u.origin + u.pathname).toBe('https://api.supabase.com/v1/oauth/authorize');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      response_type: 'code', client_id: 'cid', redirect_uri: 'https://pelluxai.com/api/supabase/callback',
      state: 'st', code_challenge: 'ch', code_challenge_method: 'S256',
    });
  });
  it('reads one cookie by exact name', () => {
    expect(cookieValue('a=1; pellux_sb_state=xyz; xpellux_sb_state=no', 'pellux_sb_state')).toBe('xyz');
    expect(cookieValue(null, 'pellux_sb_state')).toBeNull();
  });
});
