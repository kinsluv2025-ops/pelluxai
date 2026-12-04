import { domainFailures, type DomainHealthResult } from './domain-health';
import type { sendTemplateEmail } from './email-templates/send-email';

export type DomainAlertStatus = 'sent' | 'suppressed' | 'failed' | 'not_configured';

/** Only called after the admin role and recipient's verified account are checked. */
export async function emailDomainFailures(
  results: DomainHealthResult[], recipient: string, checkedAt: string,
  send: typeof sendTemplateEmail,
) {
  const alerts: Array<{ host: string; status: DomainAlertStatus }> = [];
  for (const result of results) {
    const failures = domainFailures(result);
    if (!failures.length) continue;
    const fingerprint = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(failures)));
    const hash = Array.from(new Uint8Array(fingerprint), (byte) => byte.toString(16).padStart(2, '0')).join('');
    try {
      const response = await send('domain-health-alert', recipient, {
        templateData: { host: result.host, checkedAt, failures },
        // Repeated checks of the same failure within an hour do not resend mail.
        idempotencyKey: `domain-health-${recipient}-${result.host}-${checkedAt.slice(0, 13)}-${hash}`,
      });
      alerts.push({ host: result.host, status: response.sent ? 'sent' : 'suppressed' });
    } catch {
      alerts.push({ host: result.host, status: 'failed' });
    }
  }
  return alerts;
}