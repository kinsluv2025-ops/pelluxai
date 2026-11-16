// Server-verified admin for apps built in Pellux projects: the admin is the project owner,
// signed in to the app with the same email as their Pellux AI account, and that email verified.
export async function checkAppAdmin(db: any, projectId: string, accountId: string): Promise<boolean> {
  const { data: acct } = await db.from("project_accounts").select("email, email_verified").eq("id", accountId).eq("project_id", projectId).maybeSingle();
  if (!acct?.email || !acct.email_verified) return false;
  const { data: project } = await db.from("projects").select("user_id").eq("id", projectId).maybeSingle();
  if (!project?.user_id) return false;
  const { data: owner } = await db.auth.admin.getUserById(project.user_id);
  const ownerEmail = owner?.user?.email;
  return Boolean(ownerEmail) && String(ownerEmail).toLowerCase() === String(acct.email).toLowerCase();
}

/** Only public-safe payment fields; secret keys never belong on a public page. */
export const PUBLIC_PAYMENT_FIELDS = [
  "activeGateway", "stripePublishableKey", "paypalClientId", "paystackPublicKey",
  "bankName", "bankAccountName", "bankAccountNumber",
] as const;

const SECRET_LOOKING = /^(sk_|rk_|whsec_|sk-)|secret/i;

/** Validates an owner-set password for an app account. Returns an error message or null. */
export function checkNewPassword(email: unknown, password: unknown): string | null {
  if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 255) return "Enter a valid email.";
  if (typeof password !== "string" || password.length < 8 || password.length > 200) return "Password must be at least 8 characters.";
  return null;
}

export function cleanPaymentSettings(input: unknown): { settings: Record<string, string>; rejected: string[] } {
  const settings: Record<string, string> = {};
  const rejected: string[] = [];
  if (!input || typeof input !== "object") return { settings, rejected };
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (!(PUBLIC_PAYMENT_FIELDS as readonly string[]).includes(k)) { rejected.push(k); continue; }
    const val = String(v ?? "").trim().slice(0, 200);
    if (SECRET_LOOKING.test(val)) { rejected.push(k); continue; }
    settings[k] = val;
  }
  return { settings, rejected };
}
