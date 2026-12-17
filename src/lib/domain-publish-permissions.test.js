// Safe permission check: every account below is a stand-in and every project lives in memory,
// so no live project, domain or publication is read or changed by this test.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  NOT_OWNER_DOMAIN, NOT_OWNER_PUBLISH, NOT_OWNER_UNPUBLISH,
  publishOwnedProject, readPublishAccess, saveOwnedProjectDomain, unpublishOwnedProject,
} from './project-publish.server';

const OWNER = { id: 'owner-1', label: 'project owner' };
const MEMBER = { id: 'member-2', label: 'another signed-in member' };
const ADMIN = { id: 'admin-3', label: 'platform admin who does not own the project', admin: true };
const SUSPENDED = { id: 'owner-4', label: 'suspended owner', suspended: true };
const VISITOR = null; // signed out

const seed = () => [
  { id: 'p-live', user_id: OWNER.id, is_published: true, published_slug: 'shop', published_at: '2026-01-01T00:00:00.000Z', custom_domain: 'shop.example.com', custom_domain_verified: true },
  { id: 'p-draft', user_id: OWNER.id, is_published: false, published_slug: null, published_at: null, custom_domain: null, custom_domain_verified: false },
  { id: 'p-member', user_id: MEMBER.id, is_published: true, published_slug: 'blog', published_at: '2026-02-01T00:00:00.000Z', custom_domain: 'blog.example.com', custom_domain_verified: true },
  { id: 'p-suspended', user_id: SUSPENDED.id, is_published: true, published_slug: 'old', published_at: '2026-03-01T00:00:00.000Z', custom_domain: 'old.example.com', custom_domain_verified: true },
];

/**
 * Stand-in for the projects table with the same access rules the live table has:
 * owners read and write their own rows, platform admins may only read, suspended
 * accounts and signed-out visitors get nothing, link names and domains are unique.
 */
function world() {
  const rows = seed();
  const writes = [];
  const canRead = (who, row) => Boolean(who) && !who.suspended && (row.user_id === who.id || who.admin === true);
  const canWrite = (who, row) => Boolean(who) && !who.suspended && row.user_id === who.id;
  const as = (who) => ({
    from(table) {
      if (table !== 'projects') throw new Error(`unexpected table ${table}`);
      const filters = [];
      let patch = null;
      let returning = false;
      const match = (row) => filters.every(([col, val]) => row[col] === val);
      const run = () => {
        if (!patch) return { data: rows.filter((r) => canRead(who, r) && match(r)).map((r) => ({ ...r })), error: null };
        const targets = rows.filter((r) => canWrite(who, r) && match(r));
        for (const key of ['published_slug', 'custom_domain']) {
          if (patch[key] != null && targets.length && rows.some((r) => !targets.includes(r) && r[key] === patch[key])) {
            return { data: null, error: { code: '23505' } };
          }
        }
        for (const row of targets) { Object.assign(row, patch); writes.push({ by: who.id, id: row.id, patch }); }
        return { data: returning ? targets.map((r) => ({ id: r.id })) : null, error: null };
      };
      const query = {
        update(values) { patch = values; return query; },
        select() { if (patch) returning = true; return query; },
        eq(col, val) { filters.push([col, val]); return query; },
        async maybeSingle() { const { data, error } = run(); return { data: data?.[0] ?? null, error }; },
        then(resolve, reject) { return Promise.resolve(run()).then(resolve, reject); },
      };
      return query;
    },
  });
  return { rows, writes, as };
}

const idOf = (who) => who?.id ?? '';
const OUTSIDERS = [MEMBER, ADMIN, SUSPENDED, VISITOR];
const name = (who) => who?.label ?? 'signed-out visitor';

describe('publish and domain permissions across representative accounts', () => {
  it('lets the owner publish, save a domain and unpublish their own project', async () => {
    const w = world();
    const db = w.as(OWNER);
    await expect(publishOwnedProject(db, OWNER.id, { projectId: 'p-draft', slug: 'my' }, new Date('2026-12-17T00:00:00Z'))).resolves.toEqual({ slug: 'my' });
    await expect(saveOwnedProjectDomain(db, OWNER.id, { projectId: 'p-draft', domain: 'my.example.com' })).resolves.toEqual({ ok: true, hostingNote: 'Check DNS to verify ownership before secure hosting starts.' });
    expect(w.rows.find((r) => r.id === 'p-draft')).toMatchObject({ is_published: true, published_slug: 'my', published_at: '2026-12-17T00:00:00.000Z', custom_domain: 'my.example.com', custom_domain_verified: false });
    await expect(unpublishOwnedProject(db, OWNER.id, 'p-draft')).resolves.toEqual({ ok: true });
    expect(w.rows.find((r) => r.id === 'p-draft').is_published).toBe(false);
  });

  it.each(OUTSIDERS.map((who) => [name(who), who]))('refuses %s on a project they do not own and leaves it untouched', async (_label, who) => {
    const w = world();
    const before = JSON.stringify(w.rows);
    const db = w.as(who);
    const target = who === SUSPENDED ? 'p-member' : 'p-live';
    await expect(publishOwnedProject(db, idOf(who), { projectId: target, slug: 'taken-over' })).rejects.toThrow(NOT_OWNER_PUBLISH);
    await expect(unpublishOwnedProject(db, idOf(who), target)).rejects.toThrow(NOT_OWNER_UNPUBLISH);
    await expect(saveOwnedProjectDomain(db, idOf(who), { projectId: target, domain: 'evil.example.com' })).rejects.toThrow(NOT_OWNER_DOMAIN);
    await expect(saveOwnedProjectDomain(db, idOf(who), { projectId: target, domain: null })).rejects.toThrow(NOT_OWNER_DOMAIN);
    expect(w.writes).toEqual([]);
    expect(JSON.stringify(w.rows)).toBe(before);
  });

  it('refuses an account that claims to be the owner without being signed in as them', async () => {
    const w = world();
    const before = JSON.stringify(w.rows);
    await expect(publishOwnedProject(w.as(MEMBER), OWNER.id, { projectId: 'p-live', slug: 'taken-over' })).rejects.toThrow(NOT_OWNER_PUBLISH);
    await expect(saveOwnedProjectDomain(w.as(MEMBER), OWNER.id, { projectId: 'p-live', domain: 'evil.example.com' })).rejects.toThrow(NOT_OWNER_DOMAIN);
    expect(JSON.stringify(w.rows)).toBe(before);
  });

  it('blocks a suspended owner from publishing or changing the domain of their own project', async () => {
    const w = world();
    const before = JSON.stringify(w.rows);
    const db = w.as(SUSPENDED);
    await expect(publishOwnedProject(db, SUSPENDED.id, { projectId: 'p-suspended', slug: 'back' })).rejects.toThrow(NOT_OWNER_PUBLISH);
    await expect(unpublishOwnedProject(db, SUSPENDED.id, 'p-suspended')).rejects.toThrow(NOT_OWNER_UNPUBLISH);
    await expect(saveOwnedProjectDomain(db, SUSPENDED.id, { projectId: 'p-suspended', domain: 'new.example.com' })).rejects.toThrow(NOT_OWNER_DOMAIN);
    expect(JSON.stringify(w.rows)).toBe(before);
  });

  it('never lets one account take a link name or domain another project already uses', async () => {
    const w = world();
    const before = JSON.stringify(w.rows);
    const db = w.as(OWNER);
    await expect(publishOwnedProject(db, OWNER.id, { projectId: 'p-draft', slug: 'blog' })).rejects.toThrow('That link name is taken');
    await expect(saveOwnedProjectDomain(db, OWNER.id, { projectId: 'p-draft', domain: 'blog.example.com' })).rejects.toThrow('already used by another project');
    expect(JSON.stringify(w.rows)).toBe(before);
  });

  it('shows domain settings to the owner, read-only state to a platform admin and nothing to anyone else', async () => {
    const w = world();
    const owner = await readPublishAccess(w.as(OWNER), OWNER.id, 'p-live');
    expect(owner.owned).toBe(true);
    expect(owner.row).toMatchObject({ custom_domain: 'shop.example.com', is_published: true });
    const admin = await readPublishAccess(w.as(ADMIN), ADMIN.id, 'p-live');
    expect(admin.owned).toBe(false); // may look, but gets no DNS setup records and cannot save
    expect(admin.row).toMatchObject({ custom_domain: 'shop.example.com' });
    for (const who of [MEMBER, SUSPENDED, VISITOR]) {
      expect(await readPublishAccess(w.as(who), idOf(who), 'p-live')).toEqual({ row: null, owned: false });
    }
    expect(w.writes).toEqual([]);
  });

  it('keeps the request handlers on the shared owner-only rules and behind the active-account check', () => {
    const source = readFileSync(new URL('./project-build.functions.ts', import.meta.url), 'utf8');
    for (const [fn, rule] of [['publishProject', 'publishOwnedProject'], ['unpublishProject', 'unpublishOwnedProject'], ['setProjectDomain', 'saveOwnedProjectDomain'], ['getPublishState', 'readPublishAccess']]) {
      const body = source.split(`export const ${fn} = createServerFn`)[1].split('export const ')[0];
      expect(body).toContain('.middleware([requireActiveUser])');
      expect(body).toContain(`${rule}(context.supabase, context.userId`);
      expect(body).not.toContain('supabaseAdmin');
    }
    const verify = source.split('export const verifyProjectDomain')[1].split('/** Chat mode:')[0];
    expect(verify).toContain('if (!marked?.length) throw');
    expect(verify.indexOf('if (!marked?.length) throw')).toBeLessThan(verify.indexOf('ensureCustomHostnamePair'));
  });

  it('matches the recorded database rules: admins read only, suspended accounts blocked everywhere', () => {
    const hardening = readFileSync('drizzle/migrations/0000_security_hardening_helpers_and_policies_v2.sql', 'utf8');
    expect(hardening).toMatch(/create policy "admins read projects"\s+on public\.projects\s+for select\s+to authenticated/);
    const suspension = readFileSync('drizzle/migrations/0003_security_suspension_and_definer_lockdown.sql', 'utf8');
    expect(suspension).toContain('"suspended accounts blocked" ON public.%I AS RESTRICTIVE FOR ALL TO authenticated');
  });
});
