import type { sendTemplateEmail } from './email-templates/send-email';

type OwnerDb = {
  from: (table: string) => any;
  auth: { admin: { getUserById: (id: string) => Promise<{ data: { user: { email?: string } | null } | null }> } };
};
type Contact = { id: string; email: string | null; displayName?: string | null; phone?: string | null };
type SavedRequest = { alreadyExists: boolean; request: { id: string; domain: string; current_registrar: string; created_at: string } };

/** Recipient and contact details come from authenticated server records, never form-selected addresses. */
export async function notifyNewTransferRequest(db: OwnerDb, projectId: string, contact: Contact, saved: SavedRequest, sender?: typeof sendTemplateEmail) {
  if (saved.alreadyExists) return 'already_exists' as const;
  try {
    const { data: project, error } = await db.from('projects').select('user_id').eq('id', projectId).maybeSingle();
    if (error || !project) throw new Error('Marketplace owner unavailable');
    const { data } = await db.auth.admin.getUserById(project.user_id);
    const ownerEmail = data?.user?.email;
    if (!ownerEmail) throw new Error('Marketplace owner email unavailable');
    const send = sender ?? (await import('./email-templates/send-email')).sendTemplateEmail;
    const result = await send('domain-transfer-request', ownerEmail, {
      templateData: {
        domain: saved.request.domain, registrar: saved.request.current_registrar,
        contactName: contact.displayName ?? '', contactEmail: contact.email ?? '', contactPhone: contact.phone ?? '',
        accountId: contact.id, requestId: saved.request.id, submittedAt: saved.request.created_at,
      },
      idempotencyKey: `domain-transfer-request-${saved.request.id}`,
      ...(contact.email ? { replyTo: contact.email } : {}),
    });
    return result.sent ? 'sent' as const : 'suppressed' as const;
  } catch {
    // The request remains available in Admin even if the sender is unconfigured or delivery fails.
    console.warn('[domains] Transfer request saved; owner notification unavailable.');
    return 'failed' as const;
  }
}