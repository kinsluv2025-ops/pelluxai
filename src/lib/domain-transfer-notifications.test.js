import { describe, expect, it } from 'vitest';
import { notifyNewTransferRequest } from './domain-transfer-notifications.server';

const saved = { alreadyExists: false, request: { id: 'request-1', domain: 'example.com', current_registrar: 'Cloudflare', created_at: '2026-11-25T06:25:00Z' } };
const contact = { id: 'buyer-1', email: 'buyer@example.com', displayName: 'Jane', phone: '+15551234567' };
function database() {
  const query = { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: { user_id: 'owner-1' }, error: null }; } };
  return { from: () => query, auth: { admin: { getUserById: async () => ({ data: { user: { email: 'owner@example.com' } } }) } } };
}
describe('new GetDomain transfer request notifications', () => {
  it('emails the marketplace owner with the domain, registrar and server-resolved contact details', async () => {
    const calls = [];
    const outcome = await notifyNewTransferRequest(database(), 'project-1', contact, saved, async (...args) => { calls.push(args); return { sent: true }; });
    expect(outcome).toBe('sent');
    expect(calls).toEqual([['domain-transfer-request', 'owner@example.com', {
      templateData: { domain: 'example.com', registrar: 'Cloudflare', contactName: 'Jane', contactEmail: 'buyer@example.com', contactPhone: '+15551234567', accountId: 'buyer-1', requestId: 'request-1', submittedAt: '2026-11-25T06:25:00Z' },
      idempotencyKey: 'domain-transfer-request-request-1', replyTo: 'buyer@example.com',
    }]]);
  });
  it('does not send again for an existing transfer request', async () => {
    let sends = 0;
    expect(await notifyNewTransferRequest(database(), 'project-1', contact, { ...saved, alreadyExists: true }, async () => { sends++; return { sent: true }; })).toBe('already_exists');
    expect(sends).toBe(0);
  });
  it('keeps a saved request successful when its owner notification fails', async () => {
    expect(await notifyNewTransferRequest(database(), 'project-1', contact, saved, async () => { throw new Error('Sender unconfigured'); })).toBe('failed');
  });
  it('does not retry around a suppressed recipient', async () => {
    let sends = 0;
    expect(await notifyNewTransferRequest(database(), 'project-1', contact, saved, async () => { sends++; return { sent: false, reason: 'recipient_suppressed' }; })).toBe('suppressed');
    expect(sends).toBe(1);
  });
});