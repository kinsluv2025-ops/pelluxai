import { z } from 'zod';
import { hashPassword, verifyPassword } from './project-auth.server';

const settingsSchema = z.object({ name: z.string().trim().max(80), signature: z.string().max(2000), notifications: z.boolean(), previewText: z.boolean() });
export const defaultMailSettings = { name: '', signature: '', notifications: false, previewText: true };
const scope = (projectId: string, accountId: string, key: string) => ({ project_id: projectId, account_id: accountId, config_key: key });
async function read(db: any, p: string, a: string, key: string) {
  const { data, error } = await db.from('project_fn_config').select('config_value').match(scope(p,a,key)).maybeSingle();
  if (error) throw new Error('Could not load settings.');
  try { return JSON.parse(data?.config_value || '{}'); } catch { return {}; }
}
async function save(db: any, p: string, a: string, key: string, data: unknown) {
  const { error } = await db.from('project_fn_config').upsert({ ...scope(p,a,key), config_value: JSON.stringify(data), updated_at: new Date().toISOString() }, { onConflict: 'project_id,account_id,config_key' });
  if (error) throw new Error('Could not save settings.');
}
async function digest(value: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2,'0')).join('');
}
export async function mailSettings(db: any, p: string, a: string, input?: unknown) {
  if (input !== undefined) { const checked = settingsSchema.safeParse(input); if (!checked.success) return { error: 'Check your profile and settings.' }; await save(db,p,a,'mail_preferences',checked.data); }
  return { settings: { ...defaultMailSettings, ...await read(db,p,a,'mail_preferences') }, recoveryConfigured: Boolean((await read(db,p,a,'mail_recovery')).email) };
}
async function issueCode(db: any, p: string, a: string, email: string, purpose: 'verify' | 'reset') {
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] ?? 0).slice(-6).padStart(6,'0');
  const value = { email, hash: await digest(code), expires: Date.now() + 15*60000, purpose };
  await save(db,p,a,'mail_recovery_code',value);
  try {
    const { sendTemplateEmail } = await import('./email-templates/send-email');
    const result = await sendTemplateEmail('project-code', email, { templateData: { code, purpose, appName: 'LuxMail', minutes: 15 } });
    if (!result.sent) throw new Error('Email unavailable');
  } catch { await db.from('project_fn_config').delete().match(scope(p,a,'mail_recovery_code')).eq('config_value',JSON.stringify(value)); throw new Error('The recovery code could not be sent. Try again later.'); }
}
export async function configureRecovery(db: any, p: string, box: { id: string; address: string }, input: any) {
  const email = z.string().trim().email().max(254).safeParse(input.email);
  if (!email.success || [box.address,box.address.replace('@pelluxai.com','@inbox.pelluxai.com')].includes(email.data.toLowerCase())) return { error: 'Use a separate email address you can open if locked out.' };
  if (!input.code) { await issueCode(db,p,box.id,email.data.toLowerCase(),'verify'); return { sent: true }; }
  if (!await consumeCode(db,p,box.id,String(input.code),'verify',email.data.toLowerCase())) return { error: 'Code is invalid or expired.' };
  await save(db,p,box.id,'mail_recovery',{ email: email.data.toLowerCase() });
  return { verified: true };
}
async function consumeCode(db: any, p: string, a: string, code: string, purpose: string, email?: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const value = await read(db,p,a,'mail_recovery_code');
  if (value.purpose !== purpose || !Number.isFinite(value.expires) || value.expires < Date.now() || (email && value.email !== email)) return false;
  if (value.hash !== await digest(code)) {
    // Each code allows only a few wrong guesses; after that it is destroyed and a new one must be requested.
    const attempts = (Number(value.attempts) || 0) + 1;
    const q = db.from('project_fn_config').match(scope(p,a,'mail_recovery_code')).eq('config_value',JSON.stringify(value));
    if (attempts >= 5) await q.delete(); else await db.from('project_fn_config').update({ config_value: JSON.stringify({ ...value, attempts }) }).match(scope(p,a,'mail_recovery_code')).eq('config_value',JSON.stringify(value));
    return false;
  }
  // A conditional DELETE claims a code exactly once, including concurrent requests.
  const { data, error } = await db.from('project_fn_config').delete().match(scope(p,a,'mail_recovery_code')).eq('config_value',JSON.stringify(value)).select('config_key');
  return !error && data?.length === 1;
}
export async function forgotMailbox(db: any, p: string, address: string) {
  const { data: box } = await db.from('app_mailboxes').select('id').eq('project_id',p).eq('address',address.trim().toLowerCase()).eq('status','active').maybeSingle();
  if (box) { const value = await read(db,p,box.id,'mail_recovery'); if (value.email) await issueCode(db,p,box.id,value.email,'reset'); }
  return { ok: true, message: 'If this mailbox has a verified recovery address, a code has been sent there. Otherwise contact your admin.' };
}
export async function resetMailbox(db: any, p: string, address: string, code: string, password: string) {
  if (password.length < 8 || password.length > 128) return { error: 'Password must be 8–128 characters.' };
  const { data: box } = await db.from('app_mailboxes').select('id').eq('project_id',p).eq('address',address.trim().toLowerCase()).eq('status','active').maybeSingle();
  if (!box || !await consumeCode(db,p,box.id,code,'reset')) return { error: 'Code is invalid or expired.' };
  const { error } = await db.from('app_mailboxes').update({ password_hash: await hashPassword(password), session_hash: null, session_expires_at: null }).eq('id',box.id).eq('project_id',p);
  if (error) return { error: 'Could not update password. Request a new code.' };
  return { ok: true };
}
export async function changeMailboxPassword(db: any, p: string, box: { id: string }, oldPassword: string, password: string) {
  const { data } = await db.from('app_mailboxes').select('password_hash').eq('id',box.id).eq('project_id',p).maybeSingle();
  if (!await verifyPassword(oldPassword,data?.password_hash ?? null)) return { error: 'Current password is incorrect.' };
  const { setMailboxPassword } = await import('./mailboxes.server');
  return setMailboxPassword(db,p,box.id,password);
}
