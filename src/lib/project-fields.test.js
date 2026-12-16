import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PROTECTED_PROJECT_FIELDS, rejectProtectedProjectFields } from './project-fields';

describe('protected project fields', () => {
  it('refuses requests that carry a server-owned field, in either spelling', () => {
    for (const key of ['supabase_url', 'supabaseAnonKey', 'sandbox_id', 'previewUrl', 'published_url', 'user_id', 'emailDomainVerified']) {
      expect(() => rejectProtectedProjectFields({ id: 'p', name: 'x', [key]: 'v' })).toThrow(/cannot be changed/);
    }
  });

  it('lets ordinary project edits through unchanged', () => {
    const input = { id: 'p', name: 'Shop', description: null, iconUrl: 'https://a/b.png' };
    expect(rejectProtectedProjectFields(input)).toBe(input);
  });

  it('keeps every protected field out of what a browser account may write', () => {
    const sql = readFileSync('drizzle/migrations/0068_lock_project_runtime_fields.sql', 'utf8');
    const grants = [...sql.matchAll(/GRANT (?:INSERT|UPDATE) \(([^)]*)\)\s+ON public\.projects TO authenticated/g)].map((m) => m[1].split(',').map((c) => c.trim()));
    expect(grants).toHaveLength(2);
    const [insert, update] = grants;
    for (const field of PROTECTED_PROJECT_FIELDS) {
      expect(update).not.toContain(field);
      if (field !== 'user_id') expect(insert).not.toContain(field);
    }
  });
});
