import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

// Best-effort per-email cooldown so the endpoint can't be used to flood an inbox.
const lastSent = new Map<string, number>();
const COOLDOWN_MS = 55_000;

export async function startPelluxSignup(email: string, password: string, redirectTo: string) {
  const key = email.toLowerCase();
  const now = Date.now();
  if ((lastSent.get(key) ?? 0) > now - COOLDOWN_MS) return { ok: false as const, error: "Please wait a minute before asking for another code." };
  lastSent.set(key, now);

  const { data, error } = await supabaseAdmin.auth.admin.generateLink({
    type: "signup",
    email: key,
    password,
    options: { redirectTo },
  });
  if (error?.code === "weak_password") {
    lastSent.delete(key);
    return { ok: false as const, error: "That password is too easy to guess. Please choose a stronger one." };
  }
  // Don't reveal whether an account already exists.
  if (error || !data?.properties?.email_otp) {
    console.error("signup code generation failed", error?.status, error?.code);
    return { ok: true as const };
  }
  try {
    await sendTemplateEmail("project-code", key, {
      templateData: { code: data.properties.email_otp, purpose: "verify", appName: "Pellux AI", minutes: 60 },
      idempotencyKey: `pellux-signup-${key}-${now}`,
    });
  } catch {
    lastSent.delete(key);
    return { ok: false as const, error: "We couldn't send your code right now. Please try again." };
  }
  return { ok: true as const };
}
