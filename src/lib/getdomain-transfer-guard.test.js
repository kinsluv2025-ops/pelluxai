import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../project-templates/getdomain/transfer-guard.js', import.meta.url), 'utf8');
function setup() {
  const elements = { 'tin-epp': { value: 'private-test-code' }, 'tout-epp-key': { value: 'fabricated-code' }, 'tout-copy-epp': { disabled: false }, 'tout-lock-btn': { disabled: false }, 'tout-lock-indicator': { textContent: '' } };
  const messages = [];
  const context = vm.createContext({ document: { getElementById: id => elements[id] }, showToast: message => messages.push(message) });
  vm.runInContext(code, context);
  return { context, elements, messages };
}
describe('unconfigured GetDomain transfers', () => {
  it('never moves a domain or retains the authorization code when a customer requests an inbound transfer', () => {
    const { context, elements } = setup();
    let prevented = false;
    context.handleTransferIn({ preventDefault() { prevented = true; } });
    expect(prevented).toBe(true);
    expect(elements['tin-epp'].value).toBe('');
  });
  it('never releases sample portfolio authorization codes or lets customers toggle a simulated registrar lock', () => {
    const { context, elements } = setup();
    context.handleTransferOutSelect();
    expect(elements['tout-copy-epp'].disabled).toBe(true);
    expect(elements['tout-lock-btn'].disabled).toBe(true);
    expect(elements['tout-epp-key'].value).not.toBe('fabricated-code');
  });
});