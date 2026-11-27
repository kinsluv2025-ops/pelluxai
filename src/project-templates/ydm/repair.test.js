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
});