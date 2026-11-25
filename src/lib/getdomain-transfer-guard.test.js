import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../project-templates/getdomain/transfer-guard.js', import.meta.url), 'utf8');
function setup() {
  const elements = { 'tin-domain': { value: 'example.com' }, 'tin-source': { value: 'Cloudflare' }, 'transfer-in-btn': { disabled: false }, 'gd-transfer-request-status': { textContent: '' }, 'transfer-in-form': { reset() {} }, 'tout-epp-key': { value: 'fabricated-code' }, 'tout-copy-epp': { disabled: false }, 'tout-lock-btn': { disabled: false }, 'tout-lock-indicator': { textContent: '' } };
  const messages = [];
  const calls = [];
  const context = vm.createContext({ document: { getElementById: id => elements[id], addEventListener() {} }, window: { PelluxAuth: { getUser: async () => ({ id: 'test-account' }), domainMarketplace: async body => { calls.push(body); return body.action === 'transfer_request' ? { alreadyExists: false } : { requests: [] }; } } }, transferQueue: [], renderTransfersTable() {}, showToast: message => messages.push(message) });
  vm.runInContext(code, context);
  return { context, elements, messages, calls };
}
describe('unconfigured GetDomain transfers', () => {
  it('saves only the domain and current registrar, never an authorization code or registrar execution request', async () => {
    const { context, calls } = setup();
    let prevented = false;
    await context.handleTransferIn({ preventDefault() { prevented = true; } });
    expect(prevented).toBe(true);
    expect(calls).toEqual([{ action: 'transfer_request', request: { domain: 'example.com', currentRegistrar: 'Cloudflare' } }, { action: 'transfer_requests', page: 0 }]);
  });
  it('prevents double submission before the first request finishes', async () => {
    const { context, calls } = setup();
    const event = { preventDefault() {} };
    await Promise.all([context.handleTransferIn(event), context.handleTransferIn(event)]);
    expect(calls.filter(body => body.action === 'transfer_request')).toHaveLength(1);
  });
  it('never releases sample portfolio authorization codes or lets customers toggle a simulated registrar lock', () => {
    const { context, elements } = setup();
    context.handleTransferOutSelect();
    expect(elements['tout-copy-epp'].disabled).toBe(true);
    expect(elements['tout-lock-btn'].disabled).toBe(true);
    expect(elements['tout-epp-key'].value).not.toBe('fabricated-code');
  });
});