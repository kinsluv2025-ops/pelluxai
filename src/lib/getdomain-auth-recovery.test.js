import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../project-templates/getdomain/auth-recovery.js', import.meta.url), 'utf8');
function setup() {
  const elements = {};
  for (const id of ['auth-title', 'auth-submit-btn', 'auth-toggle-text', 'auth-toggle-btn', 'auth-name-group', 'auth-terms-group', 'auth-confirm-password-group', 'auth-confirm-password', 'auth-password', 'auth-error-msg', 'auth-modal']) elements[id] = { style: { removeProperty() {} }, classList: { add() {}, remove() {} }, setAttribute() {} };
  const context = vm.createContext({ authMode: 'signin', window: { updateAuthUI() {} }, document: { getElementById: id => elements[id] } });
  vm.runInContext(code, context);
  return { elements, context };
}
describe('GetDomain auth field validation', () => {
  it('allows sign-in without completing hidden signup confirmation fields', () => {
    const { elements, context } = setup();
    context.openAuthModal('signin');
    expect(elements['auth-confirm-password'].disabled).toBe(true);
    expect(elements['auth-confirm-password'].required).toBe(false);
    expect(elements['auth-password'].minLength).toBe(1);
  });
  it('requires an enabled confirmation field for signup with the existing eight-character minimum', () => {
    const { elements, context } = setup();
    context.openAuthModal('signup');
    expect(elements['auth-confirm-password'].disabled).toBe(false);
    expect(elements['auth-confirm-password'].required).toBe(true);
    expect(elements['auth-password'].minLength).toBe(8);
  });
});