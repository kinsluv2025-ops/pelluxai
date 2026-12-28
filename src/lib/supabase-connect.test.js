import { beforeEach, describe, expect, it, vi } from 'vitest';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const PROJECT = '33333333-3333-4333-8333-333333333333';
const FOREIGN = '44444444-4444-4444-8444-444444444444';
const REF = 'abcdefghijklmnopqrst';
const REF2 = 'bbbbbbbbbbbbbbbbbbbb';
const PUB = 'sb_publishable_' + 'a'.repeat(24);
const SECRET = 'sb_secret_' + 'x'.repeat(24);

const db = { projects: [], supabase_oauth_states: [], supabase_connections: [], project_secrets: [], project_files: [], profiles: [] };
const world = { signedIn: USER, tokenReply: null, apiKeys: [], projectsStatus: 200, exchanged: [], failDelete: null };

function table(name) {
  const filters = [];
  let op = 'select', payload = null, max = Infinity;
  const match = (r) => filters.every((f) => f(r));
  const run = () => {
    if (op === "delete" && world.failDelete === name) return { data: null, error: { message: "failed" } };
    const rows = db[name];
    if (op === 'insert') { rows.push({ created_at: new Date().toISOString(), ...payload }); return { data: null, error: null }; }
    if (op === 'upsert') {
      for (const p of [].concat(payload)) {
        const key = name === 'project_secrets' ? (r) => r.project_id === p.project_id && r.name === p.name : (r) => r.user_id === p.user_id;
        const hit = rows.find(key);
        if (hit) Object.assign(hit, p); else rows.push({ ...p });
      }
      return { data: null, error: null };
    }
    if (op === 'update') { const updated = rows.filter(match); updated.forEach((r) => Object.assign(r, payload)); return { data: updated, error: null }; }
    if (op === 'delete') {
      const gone = rows.filter(match);
      db[name] = rows.filter((r) => !match(r));
      return { data: gone, error: null };
    }
    return { data: rows.filter(match).slice(0, max), error: null };
  };
  const q = {
    select: () => q,
    insert: (p) => { op = 'insert'; payload = p; return q; },
    upsert: (p) => { op = 'upsert'; payload = p; return q; },
    update: (p) => { op = 'update'; payload = p; return q; },
    delete: () => { op = 'delete'; return q; },
    eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
    lt: (k, v) => { filters.push((r) => r[k] < v); return q; },
    limit: (n) => { max = n; return q; },
    maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: null }; },
    then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
  };
  return q;
}
const client = { from: table };

vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: client }));
vi.mock('@/lib/auth.server', () => ({
  authenticateRequest: async (req) => {
    const h = req.headers.get('authorization') ?? '';
    return h === 'Bearer good' && world.signedIn ? { supabase: client, userId: world.signedIn } : null;
  },
}));
vi.mock('@/lib/active-user.server', () => ({
  isSuspended: async (_c, id) => db.profiles.some((p) => p.id === id && p.suspended),
}));
vi.mock('@/lib/ai/providers.server', () => ({ resolveStoredKey: async (k) => (k === 'supabase_client_id' ? 'cid' : 'csecret') }));

const { supabaseConnectStart, supabaseConnectFinish, supabaseConnectComplete, supabaseSelectProject, disconnectSupabaseAccount, chooseSupabaseTarget } = await import('./supabase-connect.server');

const cookiesOf = (res) => Object.fromEntries(res.headers.getSetCookie().map((c) => { const [kv] = c.split(';'); const i = kv.indexOf('='); return [kv.slice(0, i), { value: kv.slice(i + 1), raw: c }]; }));
const get = (path, headers = {}) => new Request('https://pelluxai.app' + path, { headers: { 'sec-fetch-site': 'same-origin', ...headers } });

async function begin(project = PROJECT) {
  const res = await supabaseConnectStart(get(`/api/supabase/connect?project=${project}`, { cookie: 'pellux_sb_ticket=good' }));
  const c = cookiesOf(res);
  return { res, state: c.pellux_sb_state?.value, verifier: c.pellux_sb_verifier?.value, cookies: c };
}

beforeEach(() => {
  for (const k of Object.keys(db)) db[k] = [];
  db.projects.push({ id: PROJECT, name: 'Shop', user_id: USER }, { id: FOREIGN, name: 'Theirs', user_id: OTHER });
  Object.assign(world, { signedIn: USER, apiKeys: [{ name: 'service_role', api_key: 'eyJ' + 's'.repeat(40) }, { name: 'default', type: 'secret', api_key: SECRET }, { name: 'default', type: 'publishable', api_key: PUB }], projectsStatus: 200, exchanged: [], failDelete: null });
  world.tokenReply = { access_token: 'AT', refresh_token: 'RT', expires_in: 3600, scope: 'all', project_refs: [REF] };
  vi.stubGlobal('fetch', async (url, init) => {
    const u = String(url);
    if (u.endsWith('/oauth/token')) { world.exchanged.push({ auth: init.headers.Authorization, body: Object.fromEntries(new URLSearchParams(init.body)) }); return Response.json(world.tokenReply ?? {}, { status: world.tokenReply ? 200 : 400 }); }
    if (u.endsWith('/v1/projects')) return Response.json([], { status: world.projectsStatus });
    if (u.endsWith('/api-keys')) return Response.json(world.apiKeys);
    throw new Error('unexpected fetch ' + u);
  });
});

describe('GET /api/supabase/connect', () => {
  it('sends a visitor without a confirmed sign-in back to Projects, once', async () => {
    const first = await supabaseConnectStart(get(`/api/supabase/connect?project=${PROJECT}`));
    expect(first.headers.get('location')).toBe(`/build?supabase=connect&project=${PROJECT}`);
    const again = await supabaseConnectStart(get(`/api/supabase/connect?from=build&project=${PROJECT}`, { cookie: 'pellux_sb_ticket=forged' }));
    expect(again.headers.get('location')).toBe('/build?supabase=signin');
    expect(db.supabase_oauth_states).toHaveLength(0);
  });
  it('moves an attempt started on the legacy address to the primary Projects page, once', async () => {
    const away = (q) => supabaseConnectStart(new Request(`https://www.pelluxai.com/api/supabase/connect?project=${PROJECT}${q}`, { headers: { cookie: 'pellux_sb_ticket=good' } }));
    expect((await away('')).headers.get('location')).toBe(`https://pelluxai.app/build?supabase=connect&hop=1&project=${PROJECT}`);
    expect((await away('&hop=1')).headers.get('location')).toBe('/build?supabase=failed');
    expect(db.supabase_oauth_states).toHaveLength(0);
  });
  it('never starts from a link opened by another site, even with a valid sign-in ticket', async () => {
    const path = `/api/supabase/connect?project=${PROJECT}`;
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': '', referer: 'https://evil.example/page' }, { 'sec-fetch-site': '' }]) {
      const res = await supabaseConnectStart(get(path, { cookie: 'pellux_sb_ticket=good', ...headers }));
      expect(res.headers.get('location')).toBe(`/build?supabase=connect&project=${PROJECT}`);
    }
    expect(db.supabase_oauth_states).toHaveLength(0);
    const own = await supabaseConnectStart(get(path, { cookie: 'pellux_sb_ticket=good', 'sec-fetch-site': '', referer: 'https://pelluxai.app/build' }));
    expect(own.headers.get('location')).toContain('supabase.com');
    expect(db.supabase_oauth_states).toHaveLength(1);
  });
  it('starts only for a project the account owns', async () => {
    expect((await begin(FOREIGN)).res.headers.get('location')).toBe('/build?supabase=project');
    expect((await begin('')).res.headers.get('location')).toBe('/build?supabase=project');
    expect(db.supabase_oauth_states).toHaveLength(0);
  });
  it('refuses a suspended account', async () => {
    db.profiles.push({ id: USER, suspended: true });
    expect((await begin()).res.headers.get('location')).toBe('/build?supabase=failed');
  });
  it('starts on pelluxai.app without a cross-domain hop and keeps PKCE state in 10-minute httpOnly Secure cookies', async () => {
    const { res, state, verifier, cookies } = await begin();
    const to = new URL(res.headers.get('location'));
    expect(to.origin + to.pathname).toBe('https://api.supabase.com/v1/oauth/authorize');
    expect(to.searchParams.get('redirect_uri')).toBe('https://pelluxai.app/api/supabase/callback');
    expect(to.searchParams.get('state')).toBe(state);
    expect(to.searchParams.get('code_challenge_method')).toBe('S256');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(to.searchParams.get('code_challenge')).toBe(challenge);
    expect(res.headers.get('location')).not.toContain(verifier);
    for (const name of ['pellux_sb_state', 'pellux_sb_verifier']) {
      expect(cookies[name].raw).toMatch(/Max-Age=600; HttpOnly; Secure/);
    }
    expect(cookies.pellux_sb_ticket.raw).toContain('Max-Age=0');
    expect(db.supabase_oauth_states).toEqual([expect.objectContaining({ state, user_id: USER, project_id: PROJECT, code_verifier: verifier })]);
  });
});

describe('GET /api/supabase/callback and POST /api/supabase/finish', () => {
  const jar = (state, verifier) => ({ cookie: `pellux_sb_state=${state}; pellux_sb_verifier=${verifier}` });
  const back = (state, verifier, query) => supabaseConnectFinish(get(`/api/supabase/callback?${query}`, jar(state, verifier)));
  const complete = (state, verifier, input, userId = USER) =>
    supabaseConnectComplete(get('/api/supabase/finish', jar(state, verifier)), { supabase: client, userId }, input);

  it('returns to Projects when the account declines', async () => {
    const res = await supabaseConnectFinish(get('/api/supabase/callback?error=access_denied'));
    expect(res.headers.get('location')).toBe('/build');
  });
  it('rejects a state that does not match the cookie', async () => {
    const { state, verifier } = await begin();
    expect((await back('someone-elses-state', verifier, `code=c&state=${state}`)).headers.get('location')).toBe('/build?supabase=failed');
    expect((await supabaseConnectFinish(get(`/api/supabase/callback?code=c&state=${state}`))).headers.get('location')).toBe('/build?supabase=failed');
    expect((await complete('someone-elses-state', verifier, { code: 'c', state })).result).toMatchObject({ ok: false, status: 400 });
    expect(world.exchanged).toHaveLength(0);
    expect(db.supabase_connections).toHaveLength(0);
  });
  it('hands a matching return to the picker without exchanging anything', async () => {
    const { state, verifier } = await begin();
    const res = await back(state, verifier, `code=the-code&state=${state}`);
    expect(res.headers.get('location')).toBe(`/build/supabase?code=the-code&state=${state}`);
    expect(world.exchanged).toHaveLength(0);
  });
  it('finishes only for the signed-in account that started, never another one in the same browser', async () => {
    const { state, verifier } = await begin();
    expect((await complete(state, verifier, { code: 'the-code', state }, OTHER)).result).toMatchObject({ ok: false, status: 400 });
    expect(world.exchanged).toHaveLength(0);
    expect(db.supabase_connections).toHaveLength(0);
  });
  it('exchanges the code once and saves tokens, scope and approved projects on that account', async () => {
    const { state, verifier } = await begin();
    const { result, cookies } = await complete(state, verifier, { code: 'the-code', state });
    expect(result).toEqual({ ok: true });
    expect(world.exchanged).toEqual([{
      auth: 'Basic ' + btoa('cid:csecret'),
      body: { grant_type: 'authorization_code', code: 'the-code', redirect_uri: 'https://pelluxai.app/api/supabase/callback', code_verifier: verifier },
    }]);
    expect(db.supabase_connections).toEqual([expect.objectContaining({
      user_id: USER, access_token: 'AT', refresh_token: 'RT', scope: 'all', project_refs: [REF], pending_project_id: PROJECT,
    })]);
    expect(JSON.stringify([result, cookies])).not.toMatch(/AT|RT|csecret/);
    expect(cookies.join(' ')).toMatch(/pellux_sb_state=; .*Max-Age=0/);
    expect((await complete(state, verifier, { code: 'the-code', state })).result).toMatchObject({ ok: false, status: 400 });
    expect(world.exchanged).toHaveLength(1);
  });
  it('rejects an attempt older than 10 minutes', async () => {
    const { state, verifier } = await begin();
    db.supabase_oauth_states[0].created_at = new Date(Date.now() - 11 * 60_000).toISOString();
    expect((await complete(state, verifier, { code: 'c', state })).result).toMatchObject({ ok: false, status: 400 });
    expect(world.exchanged).toHaveLength(0);
  });
  it('does not keep a connection Supabase refuses to list projects for', async () => {
    const { state, verifier } = await begin();
    world.projectsStatus = 401;
    expect((await complete(state, verifier, { code: 'c', state })).result).toMatchObject({ ok: false, status: 502 });
    expect(db.supabase_connections).toHaveLength(0);
  });
});

describe('POST /api/supabase/select', () => {
  const auth = (userId = USER) => ({ supabase: client, userId });
  const connect = (extra = {}) => db.supabase_connections.push({ user_id: USER, access_token: 'AT', refresh_token: 'RT', expires_at: new Date(Date.now() + 3_600_000).toISOString(), project_refs: [REF], pending_project_id: PROJECT, ...extra });

  it('saves only the address and publishable key on the project the connection started from', async () => {
    connect();
    db.project_files.push({ id: 'f1', project_id: PROJECT, path: 'src/lib/supabase.ts', content: 'old' });
    const res = await supabaseSelectProject(auth(), { ref: REF, projectId: PROJECT });
    expect(res).toEqual({ ok: true, projectId: PROJECT, projectName: 'Shop', url: `https://${REF}.supabase.co`, appUpdated: true });
    const saved = Object.fromEntries(db.project_secrets.map((s) => [s.name, s.value]));
    expect(saved).toEqual({ CLOUD_BACKEND_URL: `https://${REF}.supabase.co`, CLOUD_BACKEND_ANON_KEY: PUB, CLOUD_BACKEND_REF: REF });
    expect(db.project_secrets.every((s) => s.project_id === PROJECT)).toBe(true);
    const everything = JSON.stringify([res, db.project_secrets, db.project_files]);
    expect(everything).not.toContain(SECRET);
    expect(everything).not.toContain('eyJ' + 's'.repeat(40));
    expect(everything).not.toMatch(/"AT"|"RT"/);
  });
  it('refuses a project the account did not approve', async () => {
    connect();
    expect(await supabaseSelectProject(auth(), { ref: REF2, projectId: PROJECT })).toMatchObject({ ok: false, status: 403 });
    expect(db.project_secrets).toHaveLength(0);
  });
  it('refuses when the start project is no longer owned, or none was chosen', async () => {
    connect({ pending_project_id: FOREIGN });
    expect(await supabaseSelectProject(auth(), { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 404 });
    db.supabase_connections[0].pending_project_id = null;
    expect(await supabaseSelectProject(auth(), { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 400 });
    expect(await supabaseSelectProject(auth(OTHER), { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 409 });
    expect(db.project_secrets).toHaveLength(0);
  });
  it('never saves a secret key when no publishable key exists', async () => {
    connect();
    world.apiKeys = world.apiKeys.slice(0, 2);
    expect(await supabaseSelectProject(auth(), { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 422 });
    expect(db.project_secrets).toHaveLength(0);
  });
  it('does not replace a different backend already connected to the project', async () => {
    connect({ project_refs: null });
    db.project_secrets.push({ project_id: PROJECT, name: 'CLOUD_BACKEND_REF', value: REF2 });
    expect(await supabaseSelectProject(auth(), { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 409 });
    expect(db.project_secrets).toHaveLength(1);
  });
});

describe('Connect Supabase return address', () => {
  it('returns to the local test server only in development, and to the registered address everywhere else', async () => {
    const { supabaseReturnAddress } = await import('./supabase-oauth.server');
    const registered = 'https://pelluxai.app/api/supabase/callback';
    const before = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(supabaseReturnAddress('http://localhost:8080/api/supabase/connect')).toBe(registered);
      process.env.NODE_ENV = 'development';
      expect(supabaseReturnAddress('http://localhost:8080/api/supabase/connect')).toBe('http://localhost:8080/api/supabase/callback');
      expect(supabaseReturnAddress('https://pelluxai.app/api/supabase/connect')).toBe(registered);
      expect(supabaseReturnAddress('http://localhost:9999/api/supabase/connect')).toBe(registered);
      expect(supabaseReturnAddress('https://evil.example/api/supabase/connect')).toBe(registered);
    } finally {
      process.env.NODE_ENV = before;
    }
  });
  it('ignores the retired .com callback left in server settings', async () => {
    const { supabaseRedirectUri } = await import('./supabase-oauth.server');
    const before = process.env.SUPABASE_OAUTH_REDIRECT_URI;
    try {
      process.env.SUPABASE_OAUTH_REDIRECT_URI = 'https://pelluxai.com/api/supabase/callback';
      expect(supabaseRedirectUri()).toBe('https://pelluxai.app/api/supabase/callback');
    } finally {
      if (before === undefined) delete process.env.SUPABASE_OAUTH_REDIRECT_URI;
      else process.env.SUPABASE_OAUTH_REDIRECT_URI = before;
    }
  });
});

describe('safe Supabase management', () => {
  it('disconnects only the caller account and its pending attempts, retaining every app connection and file', async () => {
    db.supabase_connections.push({ user_id: USER }, { user_id: OTHER });
    db.supabase_oauth_states.push({ user_id: USER }, { user_id: OTHER });
    db.project_secrets.push({ project_id: PROJECT, name: 'CLOUD_BACKEND_REF', value: REF });
    db.project_files.push({ project_id: PROJECT, content: 'unchanged' });
    const before = JSON.stringify([db.projects, db.project_secrets, db.project_files]);
    expect(await disconnectSupabaseAccount(USER)).toEqual({ ok: true });
    expect(db.supabase_connections).toEqual([{ user_id: OTHER }]);
    expect(db.supabase_oauth_states).toEqual([{ user_id: OTHER }]);
    expect(JSON.stringify([db.projects, db.project_secrets, db.project_files])).toBe(before);
  });
  it('opens a picker for the owned project without changing its backend or another account', async () => {
    db.supabase_connections.push({ user_id: USER }, { user_id: OTHER, pending_project_id: FOREIGN });
    db.project_secrets.push({ project_id: PROJECT, name: 'CLOUD_BACKEND_REF', value: REF });
    expect(await chooseSupabaseTarget({ supabase: client, userId: USER }, PROJECT)).toEqual({ ok: true });
    expect(db.supabase_connections).toEqual([{ user_id: USER, pending_project_id: PROJECT }, { user_id: OTHER, pending_project_id: FOREIGN }]);
    expect(db.project_secrets[0].value).toBe(REF);
  });
  it('refuses another owner project and a disconnected account', async () => {
    db.supabase_connections.push({ user_id: USER, pending_project_id: PROJECT });
    await expect(chooseSupabaseTarget({ supabase: client, userId: USER }, FOREIGN)).rejects.toThrow('not found');
    expect(db.supabase_connections[0].pending_project_id).toBe(PROJECT);
    await disconnectSupabaseAccount(USER);
    await expect(chooseSupabaseTarget({ supabase: client, userId: USER }, PROJECT)).rejects.toThrow('Connect your Supabase');
  });
});


describe('Supabase management failures', () => {
  it('does not report success when account deletion fails, and keeps app credentials', async () => {
    db.supabase_connections.push({ user_id: USER });
    db.project_secrets.push({ project_id: PROJECT, name: 'CLOUD_BACKEND_REF', value: REF });
    world.failDelete = 'supabase_connections';
    await expect(disconnectSupabaseAccount(USER)).rejects.toThrow('Could not disconnect');
    expect(db.supabase_connections).toEqual([{ user_id: USER }]);
    expect(db.project_secrets[0].value).toBe(REF);
  });
  it('refuses a stale picker after another tab changes the target without saving anything', async () => {
    db.projects.push({ id: '55555555-5555-4555-8555-555555555555', user_id: USER, name: 'Other shop' });
    db.supabase_connections.push({ user_id: USER, pending_project_id: '55555555-5555-4555-8555-555555555555' });
    expect(await supabaseSelectProject({ supabase: client, userId: USER }, { ref: REF, projectId: PROJECT })).toMatchObject({ ok: false, status: 409 });
    expect(db.project_secrets).toHaveLength(0);
    expect(world.exchanged).toHaveLength(0);
  });
});
