import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { duplicateName, PROJECT_NAME_MAX } from './project-duplicate';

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
  const file = readdirSync('drizzle/migrations').filter((f) => f.endsWith('_duplicate_project.sql')).pop();
  const sql = readFileSync(`drizzle/migrations/${file}`, 'utf8');
  it('copies only for the owner and never as a privileged function', () => {
    expect(sql).toContain('SECURITY INVOKER');
    expect(sql).toContain('WHERE id = _source AND user_id = _uid');
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.duplicate_project\(uuid, text\) FROM PUBLIC, anon/);
  });
  it('carries over descriptive fields only, leaving publishing, domains and listings at defaults', () => {
    const insert = sql.split('INSERT INTO public.projects')[1].split(')')[0];
    expect(insert.replace(/\s+/g, ' ').trim()).toBe('(user_id, name, description, icon_url, logo_url, banner_url');
  });
});
