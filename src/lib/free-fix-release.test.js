import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('free fix allowance', () => {
  const source = readFileSync('src/lib/app.functions.ts', 'utf8');
  const start = source.indexOf('rpc("start_project_build"');
  const failed = source.slice(source.indexOf('} catch (error) {', start), source.indexOf('balanceAfter: null', start));
  it('hands a claimed free fix back whenever the build never starts', () => {
    expect(start).toBeGreaterThan(0);
    expect(failed).toContain('if (free) await supabaseAdmin.rpc("release_free_fix"');
    expect(failed.indexOf('release_free_fix')).toBeLessThan(failed.indexOf('return {'));
  });
  it('releases once, not also on the stopped path', () => {
    const between = source.slice(start, source.indexOf('} catch (error) {', start));
    expect(between).not.toContain('release_free_fix');
  });
});
