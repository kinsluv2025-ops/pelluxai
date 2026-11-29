import { z } from 'zod';

const idSchema = z.string().max(80).regex(/^[A-Za-z0-9-]{8,80}$/);
const scope = (projectId: string, id: string) => ({ project_id: projectId, account_id: projectId, config_key: `mail_delivery:${id}` });
export const deliveryStatuses: Record<string, string> = {
  'email.sent': 'accepted', 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed',
  'email.bounced': 'bounced', 'email.complained': 'complained', 'email.failed': 'failed', 'email.suppressed': 'suppressed',
};

export function signingReady(check: any) {
  return check?.sendingEnabled === true && check?.summary?.spf === 'verified' && check?.summary?.dkim === 'verified'
    && (check.records ?? []).filter((r: any) => r.purpose === 'SPF' || r.purpose === 'DKIM').every((r: any) => r.status === 'verified' && r.providerStatus === 'verified');
}

export async function saveDelivery(db: any, projectId: string, id: string, data: Record<string, unknown>) {
  if (!idSchema.safeParse(id).success) throw new Error('Email provider did not return a message reference.');
  const { error } = await db.from('project_fn_config').upsert({ ...scope(projectId, id), config_value: JSON.stringify({ ...data, id }), updated_at: new Date().toISOString() }, { onConflict: 'project_id,account_id,config_key' });
  if (error) throw new Error('Email was accepted, but its activity record could not be saved. Do not resend.');
}

export async function readDeliveries(db: any, projectId: string) {
  const { data, error } = await db.from('project_fn_config').select('config_value').eq('project_id', projectId).eq('account_id', projectId).like('config_key', 'mail_delivery:%').order('updated_at', { ascending: false }).limit(200);
  if (error) throw new Error('Could not load email delivery records.');
  return (data ?? []).flatMap((r: any) => { try { return [JSON.parse(r.config_value)]; } catch { return []; } });
}

export async function updateDelivery(db: any, projectId: string, id: string, status: string, at: string) {
  if (!idSchema.safeParse(id).success || !Object.values(deliveryStatuses).includes(status) || !Number.isFinite(Date.parse(at))) return false;
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error } = await db.from('project_fn_config').select('config_value').match(scope(projectId, id)).maybeSingle();
    if (error) throw new Error('Email log lookup failed.');
    if (!row) return false;
    let current: any; try { current = JSON.parse(row.config_value); } catch { return false; }
    // Provider retries and out-of-order events must not regress a delivered/bounced message to accepted.
    if ((current.statusAt && Date.parse(current.statusAt) > Date.parse(at)) || (status === 'accepted' && current.status !== 'accepted')) return true;
    const { data, error: writeError } = await db.from('project_fn_config').update({ config_value: JSON.stringify({ ...current, status, statusAt: at }), updated_at: new Date().toISOString() }).match(scope(projectId, id)).eq('config_value', row.config_value).select('config_key');
    if (writeError) throw new Error('Email log update failed.');
    if (data?.length) return true;
  }
  throw new Error('Email log update needs retry.');
}

export async function refreshDelivery(db: any, projectId: string, key: string | null) {
  if (!key) return;
  const pending = (await readDeliveries(db, projectId)).filter((r: any) => ['accepted', 'delayed'].includes(r.status)).slice(0, 10);
  for (const row of pending) {
    const r = await fetch(`https://api.resend.com/emails/${encodeURIComponent(row.id)}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r?.ok) continue;
    const body: any = await r.json();
    const status = deliveryStatuses[`email.${body.last_event}`];
    if (status && status !== 'accepted') await updateDelivery(db, projectId, row.id, status, new Date().toISOString());
  }
}