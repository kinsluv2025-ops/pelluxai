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

describe('duplicate copies files as written', () => {
  const file = readdirSync('drizzle/migrations').filter((f) => f.includes('duplicate_copy_files_as_written')).sort().pop();
  const sql = readFileSync(`drizzle/migrations/${file}`, 'utf8');
  const fn = readFileSync('src/lib/app.functions.ts', 'utf8');
  const dialog = readFileSync('src/components/duplicate-project-dialog.tsx', 'utf8');
  it('removes the guess-based rewriting of copied files', () => {
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.duplicate_project_with_integrations(uuid, text, text, boolean)');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.disconnect_duplicate_file(text, text, jsonb)');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.duplicate_service_setting(text)');
    expect(sql).not.toMatch(/DROP FUNCTION[^;]*public\.duplicate_project\(/);
  });
  it('copies through the owner-only function that unlinks the original backend', () => {
    expect(fn).toContain('rpc("duplicate_project", {');
    expect(fn).not.toContain('duplicate_project_with_integrations');
    expect(fn).not.toContain('externalServices');
  });
  it('tells the owner to review service addresses and keys kept in the files', () => {
    expect(dialog).toContain('duplicate-review-note');
    expect(dialog).not.toContain('Disconnect external service integrations');
    expect(dialog).toContain('Duplicating does not stop, unpublish or change the original project or its bot');
    expect(dialog).toContain("may control the original service's bot");
  });
});
