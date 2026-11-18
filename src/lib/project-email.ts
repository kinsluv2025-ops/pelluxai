/** Rules for emails sent by apps hosted on Pellux AI. Shared by the server and tests. */
export const EMAIL_PER_MINUTE = 5;
export const EMAIL_PER_DAY = 200;
export const EMAIL_LOG_TABLE = "_email_log";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Members may only email themselves; the verified app owner (admin) may also email the app's own verified members. */
export function emailAllowed(to: string, senderEmail: string | null | undefined, isAdmin: boolean, toIsMember = false): { ok: true } | { ok: false; error: string } {
  const target = to.trim().toLowerCase();
  if (!EMAIL_RE.test(target)) return { ok: false, error: "invalid_email" };
  if (isAdmin && toIsMember) return { ok: true };
  if (senderEmail && senderEmail.trim().toLowerCase() === target) return { ok: true };
  return { ok: false, error: "only_own_email" };
}

export function underDailyCap(sentToday: number) {
  return sentToday < EMAIL_PER_DAY;
}
