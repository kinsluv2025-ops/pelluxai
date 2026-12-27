import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('free fix allowance', () => {
  const source = readFileSync('src/lib/app.functions.ts', 'utf8');
  const start = source.indexOf('rpc("start_project_build"');
  const failed = source.slice(source.indexOf('} catch (error) {', start), source.indexOf('balanceAfter: null', start));
  it('hands a claimed free fix back whenever the build never starts', () => {
    expect(start).toBeGreaterThan(0);
    expect(failed).toContain('if (free && freeDay) await supabaseAdmin.rpc("release_free_fix_day", { _user_id: context.userId, _day: freeDay })');
    expect(failed.indexOf('release_free_fix')).toBeLessThan(failed.indexOf('return {'));
  });
  it('releases once, not also on the stopped path', () => {
    const between = source.slice(start, source.indexOf('} catch (error) {', start));
    expect(between).not.toContain('release_free_fix');
  });
  it('hands a stopped build\'s free fix back to the day it was taken on, never to today', () => {
    expect(source).toContain('rpc("claim_free_fix_day"');
    expect(source).toContain('.update({ free_fix_day: freeDay })');
    expect(source).not.toMatch(/rpc\("release_free_fix"/);
    const sql = readFileSync('drizzle/migrations/0088_suspended_issuer_roles_and_free_fix_day.sql', 'utf8');
    const cancel = sql.split('FUNCTION public.cancel_project_build')[1];
    expect(cancel).toContain("release_free_fix_day(_user, coalesce(r.free_fix_day, (r.created_at AT TIME ZONE 'utc')::date))");
    expect(cancel).not.toMatch(/release_free_fix\(_user\)/);
  });
});
