import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The sandbox row rewrites the project's preview address, so the start action must check project ownership
// before the privileged insert. Guards the order of those two steps.
describe('starting a sandbox', () => {
  it('checks the caller owns the project before the privileged sandbox row is created', () => {
    const src = readFileSync('src/lib/sandbox.functions.ts', 'utf8');
    const body = src.slice(src.indexOf('export const startProjectSandbox'), src.indexOf('export const stopProjectSandbox'));
    const ownerCheck = body.search(/\.from\("projects"\)[\s\S]{0,120}\.eq\("id", data\.projectId\)[\s\S]{0,60}\.eq\("user_id", context\.userId\)/);
    expect(ownerCheck).toBeGreaterThan(-1);
    expect(body.indexOf('if (!owned) return')).toBeGreaterThan(ownerCheck);
    expect(body.indexOf('supabaseAdmin')).toBeGreaterThan(body.indexOf('if (!owned) return'));
  });
});
