import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('./rules.js', import.meta.url), 'utf8'), context);
const rules = context.YdmRules;
const registrarContext = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('./registrar.js', import.meta.url), 'utf8'), registrarContext);

describe('YDM account and domain rules', () => {
  it('requires explicit server-confirmed admin access', () => {
    expect(rules.admin({ isAdmin: true })).toBe(true);
    expect(rules.admin({ isAdmin: false })).toBe(false);
    expect(rules.admin({ isAdmin: 'true' })).toBe(false);
    expect(rules.admin(null)).toBe(false);
  });
  it('does not announce sign-in for a pending email verification', () => {
    expect(rules.authResult({ verificationRequired: true, email: 'kinsluv2025@gmail.com' })).toBe('verify');
    expect(rules.authResult({ id: 'account' })).toBe('signed-in');
    expect(rules.authResult({})).toBe('invalid');
  });
  it('uses the entered domain exactly and rejects invalid targets', () => {
    expect(rules.search('YDM.com')).toEqual(['ydm.com']);
    expect(rules.search('vibesave')).toEqual(['vibesave.com', 'vibesave.io', 'vibesave.ai', 'vibesave.net', 'vibesave.org', 'vibesave.dev']);
    expect(rules.domain('https://www.VibeSave.com')).toBe('vibesave.com');
    expect(rules.domain('example.com/path')).toBe(null);
    expect(rules.search('<script>')).toEqual([]);
  });
  it('never reports completed registrar actions without a connected service', async () => {
    for (const name of ['registerDomain', 'initiateTransfer', 'syncDNS']) await expect(registrarContext.window.RegistrarAPI[name]('vibesave.com')).rejects.toThrow('not connected');
  });
  it('refreshes the account screen when an existing session restores after page startup', async () => {
    let reads = 0;
    const fields = new Map();
    const runtime = { currentUser: null, window: null, document: { addEventListener() {}, getElementById(id) { if (!fields.has(id)) fields.set(id, { classList: { contains: () => id === 'view-profile' } }); return fields.get(id); } }, updateAuthUI(user) { runtime.currentUser = user; }, renderProfile: async () => { reads++; }, switchView() {}, handleAddDNSRecord() {}, name: '' };
    runtime.window = runtime;
    const sandbox = vm.createContext(runtime);
    vm.runInContext(readFileSync(new URL('./runtime.js', import.meta.url), 'utf8'), sandbox);
    runtime.updateAuthUI({ id: 'restored-account', email: 'member@example.com' });
    await Promise.resolve();
    expect(runtime.currentUser.id).toBe('restored-account');
    expect(reads).toBe(1);
  });
});