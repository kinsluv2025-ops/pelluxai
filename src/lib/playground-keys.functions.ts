import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Public email-only signup: creates a lightweight account for the email and
 * returns a developer API key once. Existing emails are refused so nobody can
 * mint keys for someone else's account.
 */
export const claimFreeApiKey = createServerFn({ method: "POST" })
  .inputValidator((input: { email: string }) =>
    z.object({ email: z.string().trim().toLowerCase().email().max(254) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "anonymous";
    try {
      checkRateLimit(`freekey:${ip}`, 3, 60 * 60_000);
    } catch {
      return { ok: false as const, error: "Too many sign-ups from this network. Try again later." };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      email_confirm: false,
      user_metadata: { source: "public-dashboard" },
    });
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? "");
      return {
        ok: false as const,
        error: exists
          ? "This email already has an account. Sign in and create a key on the Developer page."
          : "Sign-up did not work. Try again.",
      };
    }

    const { generateApiKey, hashApiKey } = await import("@/lib/api-keys.server");
    const key = generateApiKey();
    const { error: keyError } = await supabaseAdmin.from("user_api_keys").insert({
      user_id: created.user.id,
      name: "Public dashboard key",
      key_hash: await hashApiKey(key),
      key_prefix: key.slice(0, 12),
      last_four: key.slice(-4),
    });
    if (keyError) {
      console.error("[claimFreeApiKey]", keyError);
      return { ok: false as const, error: "Could not create your key. Try again." };
    }
    return { ok: true as const, key };
  });
