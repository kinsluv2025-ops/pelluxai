import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { duplicateName, PROJECT_NAME_MAX, UNCONNECTED_CLIENT } from './project-duplicate';

describe('duplicate project name', () => {
  it('adds (Copy) to the original name', () => {
    expect(duplicateName('VibeSave')).toBe('VibeSave (Copy)');
    expect(duplicateName('  Ghdtrade one ')).toBe('Ghdtrade one (Copy)');
  });
  it('always fits the project name limit', () => {
    const name = duplicateName('x'.repeat(PROJECT_NAME_MAX));
    expect(name).toHaveLength(PROJECT_NAME_MAX);
    expect(name.endsWith(' (Copy)')).toBe(true);
  });
  it('falls back for an empty name', () => {
    expect(duplicateName('   ')).toBe('Untitled project (Copy)');
  });
});

describe('duplicate project database rule', () => {
  const file = readdirSync('drizzle/migrations').filter((f) => f.includes('duplicate_project_unlink_backend')).sort().pop();
  const sql = readFileSync(`drizzle/migrations/${file}`, 'utf8');
  it('copies only for the owner and never as a privileged function', () => {
    expect(sql).toContain('SECURITY INVOKER');
    expect(sql).toContain('WHERE id = _source AND user_id = _uid');
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.duplicate_project\(uuid, text, text\) FROM PUBLIC, anon/);
  });
  it('carries over descriptive fields only, leaving publishing, domains and listings at defaults', () => {
    const insert = sql.split('INSERT INTO public.projects')[1].split(')')[0];
    expect(insert.replace(/\s+/g, ' ').trim()).toBe('(user_id, name, description, icon_url, logo_url, banner_url');
  });
  it("never keeps the original's own backend connection in the copy", () => {
    expect(sql).toContain("f.path = 'src/lib/supabase.ts' AND position(_url IN f.content) > 0 THEN _unconnected_client");
    expect(UNCONNECTED_CLIENT).toContain('isBackendConfigured = false');
    expect(UNCONNECTED_CLIENT).not.toMatch(/supabase\.co/);
  });
});

describe('duplicate integration choice', () => {
  const sql = readFileSync('drizzle/migrations/0074_duplicate_external_integration_choice.sql', 'utf8');
  it('keeps connections by default and delegates owner and Cloud isolation to the existing copy', () => {
    expect(sql).toContain('_disconnect_external boolean DEFAULT false');
    expect(sql).toContain('_new := public.duplicate_project(_source, _name, _unconnected_client)');
    expect(sql).toContain('IF _disconnect_external THEN');
  });
  it('disconnects only the new project as the caller, not the original', () => {
    expect(sql).toContain('SECURITY INVOKER');
    expect(sql).toContain('WHERE project_id = _new AND user_id = auth.uid()');
    expect(sql).toContain('FROM PUBLIC, anon');
  });
});
