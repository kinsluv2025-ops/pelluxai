import { describe, expect, it, vi } from 'vitest';
import { checkSupabaseOAuth, OAUTH_TEST_CALLBACK } from './supabase-oauth-check.server';
const credentials = { clientId: 'test-client-id', clientSecret: 'test-client-secret' };
const authorize = () => new Response(null, { status: 302, headers: { Location: 'https://supabase.com/dashboard' } });
const token = (error, status = 400) => new Response(JSON.stringify({ error }), { status });

describe('Admin OAuth preflight', () => {
  it('reports both missing fields without contacting the provider', async () => {
    const fetch = vi.fn();
    const r = await checkSupabaseOAuth({ clientId: '', clientSecret: '' }, fetch);
    expect(r.checks.filter(c => c.status === 'error')).toHaveLength(2);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects whitespace without silently changing the draft', async () => {
    const fetch = vi.fn();
    const r = await checkSupabaseOAuth({ ...credentials, clientSecret: ' secret ' }, fetch);
    expect(r.checks[0].message).toContain('spaces');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('uses fixed provider URLs and never sends the secret to authorize', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(authorize()).mockResolvedValueOnce(token('invalid_grant'));
    await checkSupabaseOAuth(credentials, fetch);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toContain(encodeURIComponent(OAUTH_TEST_CALLBACK));
    expect(url).not.toContain(credentials.clientSecret);
    expect(options.redirect).toBe('manual');
    const [tokenUrl, request] = fetch.mock.calls[1];
    expect(tokenUrl).toBe('https://api.supabase.com/v1/oauth/token');
    expect(request.redirect).toBe('manual');
    expect(request.body).toContain('pellux-preflight-');
    expect(request.headers.Authorization).toBe('Basic ' + btoa(credentials.clientId + ':' + credentials.clientSecret));
  });
  it('gives an exact callback fix without reflecting upstream secret text', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('redirect_uri not allowed ' + credentials.clientSecret, { status: 400 })).mockResolvedValueOnce(token('invalid_client', 401));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.find(c => c.name === 'Callback').status).toBe('error');
    expect(r.checks.find(c => c.name === 'Callback').message).toContain(OAUTH_TEST_CALLBACK);
    expect(JSON.stringify(r)).not.toContain(credentials.clientSecret);
  });
  it('reports rejected client credentials', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(authorize()).mockResolvedValueOnce(token('invalid_client'));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.find(c => c.name === 'Client authentication').status).toBe('error');
  });
  it('does not claim invalid_grant proves the secret or callback is valid', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(authorize()).mockResolvedValueOnce(token('invalid_grant'));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.find(c => c.name === 'Client authentication').status).toBe('warning');
    expect(r.checks.find(c => c.name === 'Callback').status).toBe('warning');
    expect(r.checks.filter(c => c.status === 'pass').map(c => c.name)).toEqual(['Required fields']);
  });
  it('reports provider rate limits with a retry action', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('limited', { status: 429 })).mockResolvedValueOnce(token('rate_limited', 429));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.filter(c => c.message.includes('Wait a minute and retry'))).toHaveLength(2);
  });
  it('handles network failure without returning exception details', async () => {
    const fetch = vi.fn().mockRejectedValue(new Error(credentials.clientSecret));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.find(c => c.name === 'Client authentication').status).toBe('error');
    expect(JSON.stringify(r)).not.toContain(credentials.clientSecret);
  });
  it('treats malformed responses as inconclusive', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(authorize()).mockResolvedValueOnce(new Response('not JSON', { status: 503 }));
    const r = await checkSupabaseOAuth(credentials, fetch);
    expect(r.checks.find(c => c.name === 'Client authentication').status).toBe('warning');
  });
});
