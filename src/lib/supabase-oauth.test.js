import { describe, expect, it } from 'vitest';
import { publicSupabaseKey, supabaseProjectList, supabaseProjectUrl } from './supabase-oauth';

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
