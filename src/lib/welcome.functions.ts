import { createServerFn } from "@tanstack/react-start";

import { requireActiveUser } from "@/lib/active-user.server";

/**
 * Sends the one-time welcome email to the signed-in user. Safe to call on every
 * first-session load: the idempotency key dedupes per account.
 */
export const sendWelcomeEmail = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const claims = context.claims as { email?: string; user_metadata?: Record<string, unknown> };
    const email = claims.email;
    if (!email) return { sent: false };
    // Only write to an address its owner has proven: a followed email link or a provider-verified sign-in.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { emailOwnershipProven } = await import("@/lib/email-proof");
      const { data: who, error } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      if (error || !emailOwnershipProven(who.user, email)) return { sent: false };
    } catch {
      return { sent: false };
    }
    const meta = claims.user_metadata ?? {};
    const name = typeof meta["full_name"] === "string" ? (meta["full_name"] as string).split(" ")[0] : undefined;
    const { getPricing } = await import("@/lib/pricing.server");
    const { SITE_URL } = await import("@/lib/site");
    let dailyCredits = 15;
    try {
      dailyCredits = (await getPricing()).dailyFreeCredits;
    } catch {}
    try {
      const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
      const r = await sendTemplateEmail("welcome", email, {
        templateData: { name, dailyCredits, appUrl: SITE_URL },
        idempotencyKey: `welcome-${context.userId}`,
      });
      return { sent: r.sent };
    } catch (e) {
      console.error("welcome email failed", e instanceof Error ? e.name : "error");
      return { sent: false };
    }
  });
