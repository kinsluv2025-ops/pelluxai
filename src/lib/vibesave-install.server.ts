import { z } from 'zod';
import { VIBESAVE_INSTALL } from './vibesave-install';
const PATH = 'src/lib/installCard.ts';
const PROJECT = '4cbbd551-5c10-459f-816c-90bfaa1ef40a';
const t = (max: number) => z.string().trim().min(1).max(max);
const apkUrl = z.string().trim().max(500).refine(v => v === '' || /^https:\/\/[^\s"'<>]+$/i.test(v), 'APK link must start with https://');
export const installSchema = z.object({
  title: t(80), subtitle: t(200), androidLabel: t(40), iphoneLabel: t(40), helpLabel: t(40), apkLabel: t(40), apkNote: t(300),
  apkUrl, helpIntro: t(300), androidSteps: t(1200), iphoneText: t(600), footnote: z.string().trim().max(300),
});
export async function manageVibeSaveInstall(db: any, projectId: string, isAdmin: boolean, input: Record<string, unknown>) {
  if (!isAdmin || projectId !== PROJECT) return { error: 'Only the VibeSave owner can edit the install card.', status: 403 };
  const { data: existing, error: readError } = await db.from('project_files').select('id,content').match({ project_id: projectId, path: PATH }).maybeSingle();
  if (readError) return { error: 'Could not load the install card. Try again.', status: 503 };
  let card = { ...VIBESAVE_INSTALL };
  if (existing) {
    try { card = { ...card, ...(installSchema.partial().parse(JSON.parse(existing.content.replace(/^[\s\S]*?export default /, '').replace(/;\s*$/, ''))) as Partial<typeof card>) }; }
    catch { return { error: 'Saved install card could not be read. No changes were made.', status: 503 }; }
  }
  if (input['action'] === 'install-get') {
    let stats = null;
    try { stats = await (await import('./vibesave-install-events.server')).installStats(db, Number(input['days']) || 30); } catch { /* stats never block editing */ }
    return { card, stats };
  }
  const parsed = installSchema.safeParse(input['card']);
  if (!parsed.success) return { error: parsed.error.issues.some(i => i.path[0] === 'apkUrl') ? 'APK link must start with https://' : 'Fill in every button and instruction (keep them short).', status: 400 };
  const content = '// Saved from VibeSave Admin. Plain text only.\nexport default ' + JSON.stringify(parsed.data, null, 2) + ';\n';
  const { data: owner, error: ownerError } = await db.from('projects').select('user_id').eq('id', projectId).maybeSingle();
  if (ownerError || !owner) return { error: 'Could not verify project ownership.', status: 503 };
  const result = existing
    ? await db.from('project_files').update({ content, updated_at: new Date().toISOString() }).eq('id', existing.id).eq('content', existing.content).select('id')
    : await db.from('project_files').insert({ project_id: projectId, user_id: owner.user_id, path: PATH, content }).select('id');
  if (result.error || !result.data?.length) return { error: 'Install card changed or could not save. Reload and try again.', status: 409 };
  return { ok: true, card: parsed.data };
}
