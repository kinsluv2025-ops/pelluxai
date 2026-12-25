/** Auth user fields needed to decide whether someone has proven they own their email address. */
export type EmailProofUser = {
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  confirmation_sent_at?: string | null | undefined;
  invited_at?: string | null | undefined;
  identities?: Array<{ provider?: string; identity_data?: Record<string, unknown> | null | undefined }> | null | undefined;
};

/**
 * Auto-confirmed sign-ups carry a confirmation date without mailbox proof. Real proof is a
 * followed email link (confirmation or invitation) or a provider-verified identity for the same address.
 */
export function emailOwnershipProven(user: EmailProofUser | null | undefined, email: string): boolean {
  if (!user) return false;
  const wanted = email.trim().toLowerCase();
  if (!wanted || (user.email ?? "").toLowerCase() !== wanted) return false;
  if (user.email_confirmed_at && (user.confirmation_sent_at || user.invited_at)) return true;
  return (user.identities ?? []).some((i) => {
    const d = (i.identity_data ?? {}) as Record<string, unknown>;
    return i.provider !== "email" && d["email_verified"] === true && String(d["email"] ?? "").toLowerCase() === wanted;
  });
}

/** Role rows granted by someone who lost their authority are cancelled only for invitees who never signed in. */
export function pendingInviteeIds(
  granted: Array<{ user_id: string }>,
  signedIn: (userId: string) => boolean,
): string[] {
  return [...new Set(granted.map((g) => g.user_id))].filter((id) => !signedIn(id));
}
