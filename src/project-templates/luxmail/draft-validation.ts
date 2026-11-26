export function draftError(draft: { recipient: string; subject: string; body: string }, email: string) {
  if (!draft.recipient.trim() || !draft.subject.trim() || !draft.body.trim()) return 'Recipient, subject, and body are required';
  if (draft.subject.length > 150) return 'Subject must be 150 characters or less';
  if (draft.body.length > 5000) return 'Body must be 5000 characters or less';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.recipient.trim()) || draft.recipient.trim().toLowerCase() !== email.trim().toLowerCase()) return 'Test email recipient must match your signed-in account email';
  return '';
}