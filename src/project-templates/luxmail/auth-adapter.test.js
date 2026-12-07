import { describe, expect, it, vi } from 'vitest';
import { createProjectAuthAdapter } from './auth-adapter';

function setup() {
  const user = { id: 'actual-account', email: 'test@example.com', displayName: 'LuxMail test' };
  let listener;
  const unsubscribe = vi.fn();
  const sdk = {
    getUser: vi.fn(async () => user), signIn: vi.fn(async () => user),
    signUp: vi.fn(async () => ({ verificationRequired: true })),
    verifyEmail: vi.fn(async () => user), signInWithGoogle: vi.fn(async () => user),
    resendCode: vi.fn(async () => ({})),
    signOut: vi.fn(async () => {}), invoke: vi.fn(async () => ({ isAdmin: false })),
    onChange: fn => { listener = fn; return unsubscribe; },
  };
  return { sdk, user, unsubscribe, emit: value => listener?.(value), auth: createProjectAuthAdapter(async () => sdk) };
}
describe('LuxMail real project accounts', () => {
  it('calls the SDK positional sign-in API and retains the real ID', async () => {
    const { sdk, auth } = setup();
    const result = await auth.signInWithPassword({ email: 'test@example.com', password: 'fixture-only' });
    expect(sdk.signIn).toHaveBeenCalledWith('test@example.com', 'fixture-only');
    expect(result.data.user.id).toBe('actual-account');
  });
  it('keeps verification-required signups signed out', async () => {
    const { sdk, auth } = setup();
    const result = await auth.signUp({ email: 'test@example.com', password: 'fixture-only', options: { data: { name: 'Test' } } });
    expect(sdk.signUp).toHaveBeenCalledWith('test@example.com', 'fixture-only', 'Test');
    expect(result.data.user).toBeNull();
    expect(result.error.message).toContain('Verification required');
  });
  it('verifies the email and code together', async () => {
    const { sdk, auth } = setup();
    await auth.verifyEmail('test@example.com', '123456');
    expect(sdk.verifyEmail).toHaveBeenCalledWith('test@example.com', '123456');
  });
  it('returns the session wrapper expected by the app', async () => {
    const { auth } = setup();
    expect((await auth.getSession()).data.session.user.id).toBe('actual-account');
  });
  it('does not claim success when signup fails', async () => {
    const { sdk, auth } = setup();
    sdk.signUp.mockRejectedValueOnce(new Error('Email sending unavailable'));
    const result = await auth.signUp({ email: 'test@example.com', password: 'fixture-only' });
    expect(result.data.user).toBeNull();
    expect(result.error.message).toBe('Email sending unavailable');
  });
  it('really resends a code and propagates delivery failures', async () => {
    const { sdk, auth } = setup();
    await auth.resendCode('test@example.com');
    expect(sdk.resendCode).toHaveBeenCalledWith('test@example.com');
    sdk.resendCode.mockRejectedValueOnce(new Error('Code could not be sent'));
    await expect(auth.resendCode('test@example.com')).rejects.toThrow('Code could not be sent');
  });
  it('subscribes to actual user events and cleans up the SDK function', async () => {
    const { auth, emit, user, unsubscribe } = setup();
    const callback = vi.fn();
    const subscription = auth.onAuthStateChange(callback);
    await Promise.resolve(); await Promise.resolve();
    emit(user); emit(null);
    expect(callback.mock.calls[0][0]).toBe('SIGNED_IN');
    expect(callback.mock.calls[0][1].user.id).toBe('actual-account');
    expect(callback.mock.calls[1]).toEqual(['SIGNED_OUT', null]);
    subscription.data.subscription.unsubscribe();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});