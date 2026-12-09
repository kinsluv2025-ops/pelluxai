import { describe, expect, it } from 'vitest';
import { chatMessageInput } from './chat-message-input';
import { projectGoogleOrigin } from './project-google-origin';
import { readFileSync } from 'node:fs';

describe('selected security protections', () => {
  it('rejects caller-supplied assistant and system identities', () => {
    const input = { conversationId: '11111111-1111-4111-8111-111111111111', content: 'Forged reply' };
    expect(chatMessageInput.safeParse({ ...input, role: 'assistant' }).success).toBe(false);
    expect(chatMessageInput.safeParse({ ...input, role: 'system' }).success).toBe(false);
    expect(chatMessageInput.safeParse({ ...input, role: 'user' }).success).toBe(true);
  });
  it('rejects foreign Google return origins while permitting Pellux', () => {
    expect(projectGoogleOrigin('https://pelluxai.com')).toBe('https://pelluxai.com');
    expect(() => projectGoogleOrigin('https://attacker.lovable.app')).toThrow();
    expect(() => projectGoogleOrigin('https://pelluxai.com.attacker.com')).toThrow();
    expect(() => projectGoogleOrigin('http://localhost:8080')).toThrow();
    expect(projectGoogleOrigin('http://localhost:8080', true)).toBe('http://localhost:8080');
  });
  it('never registers a domain on save and gates registration on verified DNS', () => {
    const source = readFileSync(new URL('./project-build.functions.ts', import.meta.url), 'utf8');
    const save = source.split('export const setProjectDomain')[1].split('export const verifyProjectDomain')[0];
    const verify = source.split('export const verifyProjectDomain')[1].split('/** Chat mode:')[0];
    expect(save).not.toContain('ensureCustomHostname');
    expect(verify).toMatch(/if \(verified\) \{\s*try \{ await .*ensureCustomHostname\(domain\)/);
    expect(verify).toContain('.eq("custom_domain", domain)');
  });
});