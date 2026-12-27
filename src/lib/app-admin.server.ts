// Server-verified admin for apps built in Pellux projects: the admin is the project owner,
// signed in to the app with the same email as their Pellux AI account, and that email verified.
// Extra owner-approved app admins per project (still require a verified app account with that email).
export const EXTRA_APP_ADMINS: Record<string, readonly string[]> = {
  "b982a485-6ccf-4e89-bc4b-81022e272ed4": ["kinsluvapp@gmail.com"], // YDM
};

export async function checkAppAdmin(db: any, projectId: string, accountId: string): Promise<boolean> {
  const { data: acct } = await db.from("project_accounts").select("email, email_verified").eq("id", accountId).eq("project_id", projectId).maybeSingle();
  if (!acct?.email || !acct.email_verified) return false;
  // This app's owner requested a fixed owner-only Admin identity, even if project ownership changes.
  if (projectId === "4cbbd551-5c10-459f-816c-90bfaa1ef40a" && String(acct.email).toLowerCase() !== "kinsluv2025@gmail.com") return false;
  if ((EXTRA_APP_ADMINS[projectId] ?? []).includes(String(acct.email).toLowerCase())) return true;
  const { data: project } = await db.from("projects").select("user_id").eq("id", projectId).maybeSingle();
  if (!project?.user_id) return false;
  // A suspended Pellux owner loses owner Admin in their apps, even with a still-valid app session.
  const { data: ownerProfile, error: profileError } = await db.from("profiles").select("suspended").eq("id", project.user_id).maybeSingle();
  if (profileError || ownerProfile?.suspended) return false;
  const { data: owner } = await db.auth.admin.getUserById(project.user_id);
  const ownerEmail = owner?.user?.email;
  return Boolean(ownerEmail) && String(ownerEmail).toLowerCase() === String(acct.email).toLowerCase();
}

/** Only public-safe payment fields; secret keys never belong on a public page. */
export const PUBLIC_PAYMENT_FIELDS = [
  "activeGateway", "stripePublishableKey", "paypalClientId", "paystackPublicKey",
  "bankName", "bankAccountName", "bankAccountNumber",
  "monthlyPlanName", "monthlyPrice", "monthlyCurrency", "stripeMonthlyLink", "stripeBuyButtonId", "stripeBuyButtonKey",
] as const;

/** Monthly plan fields any signed-in app visitor may read so they can subscribe. */
export const PUBLIC_PLAN_FIELDS = ["monthlyPlanName", "monthlyPrice", "monthlyCurrency", "stripeMonthlyLink"] as const;

/** Project-scoped Resend key name in service-role-only project_secrets. */
export const APP_RESEND_SECRET = "APP_RESEND_API_KEY";

/** Returns an error message, or null when the value looks like a Resend API key. */
export function checkResendKey(key: unknown): string | null {
  if (typeof key !== "string" || !/^re_[A-Za-z0-9_]{10,200}$/.test(key.trim())) return "That doesn't look like a Resend API key (it starts with re_).";
  return null;
}

export function maskKey(key: string): string {
  return key.length > 8 ? `re_••••${key.slice(-4)}` : "re_••••";
}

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
    if (k === "stripeMonthlyLink" && val && !/^https:\/\/(buy\.stripe\.com|checkout\.stripe\.com)\//.test(val)) { rejected.push(k); continue; }
    if (k === "stripeBuyButtonId" && val && !/^buy_btn_[A-Za-z0-9]{8,80}$/.test(val)) { rejected.push(k); continue; }
    if (k === "stripeBuyButtonKey" && val && !/^pk_(live|test)_[A-Za-z0-9]{8,190}$/.test(val)) { rejected.push(k); continue; }
    if (k === "monthlyPrice" && val && !/^\d{1,6}(\.\d{1,2})?$/.test(val)) { rejected.push(k); continue; }
    settings[k] = val;
  }
  return { settings, rejected };
}
