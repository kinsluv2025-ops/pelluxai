import { z } from 'zod';
import { VIBESAVE_PAGES } from './vibesave-pages';
const PATH = 'src/lib/sitePages.ts';
const pageSchema = z.object({ title: z.string().trim().min(1).max(100), body: z.string().trim().min(1).max(8000) });
const pagesSchema = z.object({ privacy: pageSchema, about: pageSchema, contact: pageSchema });
const editSchema = z.object({ page: z.enum(['privacy', 'about', 'contact']), title: pageSchema.shape.title, body: pageSchema.shape.body });
export async function manageVibeSavePages(db: any, projectId: string, isAdmin: boolean, input: Record<string, unknown>) {
  if (!isAdmin || projectId !== '4cbbd551-5c10-459f-816c-90bfaa1ef40a') return { error: 'Only the VibeSave owner can edit these pages.', status: 403 };
  const { data: existing, error: readError } = await db.from('project_files').select('id,content').match({ project_id: projectId, path: PATH }).maybeSingle();
  if (readError) return { error: 'Could not load pages. Try again.', status: 503 };
  let pages = structuredClone(VIBESAVE_PAGES);
  if (existing) {
    try { pages = pagesSchema.parse(JSON.parse(existing.content.replace(/^[\s\S]*?export default /, '').replace(/;\s*$/, ''))); }
    catch { return { error: 'Saved pages could not be read. No changes were made.', status: 503 }; }
  }
  if (input['action'] === 'pages-get') return { pages };
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { error: 'Enter a title (1–100 characters) and page text (1–8,000 characters).', status: 400 };
  const { page, title, body } = parsed.data;
  const content = '// Saved from VibeSave Admin. Plain text only.\nexport default ' + JSON.stringify({ ...pages, [page]: { title, body } }, null, 2) + ';\n';
  const { data: owner, error: ownerError } = await db.from('projects').select('user_id').eq('id', projectId).maybeSingle();
  if (ownerError || !owner) return { error: 'Could not verify project ownership.', status: 503 };
  // Compare-and-swap avoids silently overwriting another administrator's edit.
  const result = existing
    ? await db.from('project_files').update({ content, updated_at: new Date().toISOString() }).eq('id', existing.id).eq('content', existing.content).select('id')
    : await db.from('project_files').insert({ project_id: projectId, user_id: owner.user_id, path: PATH, content }).select('id');
  if (result.error || !result.data?.length) return { error: 'Pages changed or could not save. Reload the editor and try again.', status: 409 };
  return { ok: true, pages: { ...pages, [page]: { title, body } } };
}
