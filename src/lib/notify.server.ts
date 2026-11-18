// Server-only. Creates in-app alerts and emails them when the user's switch is on.
import { shouldEmail } from "@/lib/notify-prefs.js";

const SITE = "https://pelluxai.com";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export async function notifyUser(
  userId: string,
  kind: string,
  title: string,
  body?: string,
  link?: string,
) {
  try {
    const db = await admin();
    const { data: prefs } = await db.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle();
    if (!prefs || prefs.in_app !== false) {
      await db.from("notifications").insert({ user_id: userId, kind, title, body: body ?? null, link: link ?? null });
    } else if (shouldEmail(kind, prefs)) {
      // Bell is off but email is on: keep a hidden row so the email still goes out once.
      await db.from("notifications").insert({ user_id: userId, kind, title, body: body ?? null, link: link ?? null, read_at: new Date().toISOString() });
    }
    await sendPendingNotificationEmails(userId);
  } catch {
    console.error("[notify] failed");
  }
}

/** Emails every not-yet-handled alert (for one user, or everyone when omitted). */
export async function sendPendingNotificationEmails(userId?: string) {
  const db = await admin();
  let q = db.from("notifications").select("id,user_id,kind,title,body,link").is("email_status", null).order("created_at").limit(50);
  if (userId) q = q.eq("user_id", userId);
  const { data: rows } = await q;
  let sent = 0;
  for (const n of rows ?? []) {
    // Claim first so overlapping callers never send the same alert twice.
    const { data: claimed } = await db.from("notifications").update({ email_status: "sending" }).eq("id", n.id).is("email_status", null).select("id");
    if (!claimed?.length) continue;
    let status = "skipped";
    try {
      const { data: prefs } = await db.from("notification_preferences").select("*").eq("user_id", n.user_id).maybeSingle();
      if (shouldEmail(n.kind, prefs)) {
        const { data: u } = await db.auth.admin.getUserById(n.user_id);
        const email = u?.user?.email;
        if (email) {
          const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
          const r = await sendTemplateEmail("account-alert", email, {
            templateData: { title: n.title, body: n.body ?? "", url: n.link ? `${SITE}${n.link}` : SITE },
            idempotencyKey: `notification-${n.id}`,
          });
          status = r.sent ? "sent" : "suppressed";
          if (r.sent) sent++;
        }
      }
    } catch {
      status = "failed";
      console.error("[notify] email failed");
    }
    await db.from("notifications").update({ email_status: status }).eq("id", n.id);
  }
  return sent;
}
