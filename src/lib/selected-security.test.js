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
    expect(verify).toMatch(/if \(verified\) \{\s*try \{\s*const pair = await .*ensureCustomHostnamePair\(domain\)/);
    expect(verify).toContain('.eq("custom_domain", domain)');
  });

  it('keeps closing a removed admin\'s live rooms until every earlier pass has expired', async () => {
    const { closeUserLiveKitRoomsUntilPassesExpire, MAX_ROOM_TTL } = await import('./livekit.server');
    let clock = 0;
    const closedAt = [];
    await closeUserLiveKitRoomsUntilPassesExpire('user-1', {
      now: () => clock,
      wait: async (ms) => { clock += ms; },
      close: async () => { closedAt.push(clock); },
    });
    expect(closedAt[0]).toBe(0);
    expect(closedAt.at(-1)).toBeGreaterThan(MAX_ROOM_TTL * 1000);
    for (let i = 1; i < closedAt.length; i++) expect(closedAt[i] - closedAt[i - 1]).toBeLessThanOrEqual(1000);
    const admin = readFileSync('src/lib/admin.functions.ts', 'utf8');
    expect(admin).toContain('closeUserLiveKitRoomsUntilPassesExpire(data.userId)');
  });

  it('ends live-room access as soon as an account is suspended', () => {
    const admin = readFileSync('src/lib/admin.functions.ts', 'utf8');
    const suspend = admin.split('export const adminSetSuspended')[1].split('export const adminListTable')[0];
    expect(suspend).toMatch(/if \(data\.suspended\) \{[\s\S]*closeUserLiveKitRoomsUntilPassesExpire\(data\.userId\)/);
    const live = readFileSync('src/lib/livekit.server.ts', 'utf8');
    const gate = live.split('export async function hasActiveDevSubscription')[1].split('export async function issueRoomToken')[0];
    expect(gate.indexOf('profile?.suspended) return false')).toBeGreaterThan(-1);
    expect(gate.indexOf('profile?.suspended) return false')).toBeLessThan(gate.indexOf('isWorkspaceAdmin(userId)'));
  });

  it('never sends Apple a return address taken from the request host', () => {
    for (const f of ['start', 'callback']) {
      const src = readFileSync(`src/routes/api/public/project-auth.apple.${f}.ts`, 'utf8');
      expect(src).toContain('projectGoogleOrigin(url.origin');
      expect(src).not.toContain('${url.origin}/api/public');
    }
    expect(() => projectGoogleOrigin('https://myndely.live')).toThrow();
  });
});
