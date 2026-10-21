import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Current developer plan status for the signed-in user. */
export const getMyDevSubscription = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { getDevPlans, getPricing } = await import("@/lib/pricing.server");
    const { plans: DEV_PLANS, trialDays: TRIAL_DAYS } = await getDevPlans();
    const buttonId = (await getPricing()).devButtonId ?? "";
    const { data } = await context.supabase
      .from("developer_subscriptions")
      .select("status, current_period_end, plan")
      .maybeSingle();
    const { isWorkspaceAdmin } = await import("@/lib/livekit.server");
    const isAdmin = await isWorkspaceAdmin(context.userId);
    const paid =
      data?.status === "active" &&
      (!data.current_period_end || new Date(data.current_period_end).getTime() > Date.now());
    return {
      userId: context.userId,
      plans: DEV_PLANS,
      trialDays: TRIAL_DAYS,
      buttonId,
      plan: isAdmin ? "admin" : (data?.plan ?? null),
      onTrial: !isAdmin && data?.plan === "trial",
      trialUsed: isAdmin || !!data,
      status: isAdmin ? "active" : (data?.status ?? "none"),
      renewsAt: isAdmin ? null : (data?.current_period_end ?? null),
      active: isAdmin || paid,
      isAdmin,
    };
  });

/** Starts the one-time free trial (no card needed). */
export const startDevTrial = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { getDevPlans } = await import("@/lib/pricing.server");
    const { trialDays: TRIAL_DAYS } = await getDevPlans();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("developer_subscriptions")
      .select("user_id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing) return { ok: false as const, error: "Your free trial has already been used." };
    const end = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString();
    const { error } = await supabaseAdmin.from("developer_subscriptions").insert({
      user_id: context.userId,
      plan: "trial",
      status: "active",
      current_period_end: end,
    });
    if (error) return { ok: false as const, error: "Could not start the trial." };
    return { ok: true as const, endsAt: end };
  });

/** Starts a monthly or yearly Stripe subscription checkout. */
export const startDevSubscription = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { returnUrl?: string; interval?: "month" | "year" }) =>
    z
      .object({ returnUrl: z.string().url().max(400).optional(), interval: z.enum(["month", "year"]).default("month") })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { getDevPlans } = await import("@/lib/pricing.server");
    const { plans: DEV_PLANS } = await getDevPlans();
    const plan = DEV_PLANS[data.interval];
    const { stripeRequest, StripeNotConfiguredError } = await import("@/lib/stripe.server");

    const { safeReturnBase } = await import("@/lib/site");
    const base = safeReturnBase(data.returnUrl);
    try {
      const session = await stripeRequest<{ url?: string }>("/checkout/sessions", {
        mode: "subscription",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(plan.amountCents),
        "line_items[0][price_data][recurring][interval]": plan.interval,
        "line_items[0][price_data][product_data][name]": `${plan.name} — live voice & video`,
        success_url: `${base}/developer?plan=success`,
        cancel_url: `${base}/developer?plan=cancelled`,
        client_reference_id: context.userId,
        "metadata[user_id]": context.userId,
        "metadata[kind]": "dev_subscription",
        "subscription_data[metadata][user_id]": context.userId,
        "subscription_data[metadata][plan]": plan.id,
      });
      if (!session.url) return { ok: false as const, error: "The payment service did not return a payment page." };
      return { ok: true as const, url: session.url };
    } catch (error) {
      if (error instanceof StripeNotConfiguredError) return { ok: false as const, error: error.message };
      console.error("[livekit] subscription checkout failed", error);
      return { ok: false as const, error: "Could not start the payment. Please try again." };
    }
  });

/** Issues a test room token for the signed-in subscriber. */
export const createMyRoomToken = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { room: string }) =>
    z.object({ room: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { hasActiveDevSubscription, issueRoomToken, LiveKitNotConfiguredError } = await import(
      "@/lib/livekit.server"
    );
    if (!(await hasActiveDevSubscription(context.userId))) {
      return { ok: false as const, error: "Start your free trial or subscribe to open live rooms." };
    }
    try {
      return { ok: true as const, ...(await issueRoomToken(context.userId, data.room)) };
    } catch (error) {
      if (error instanceof LiveKitNotConfiguredError) return { ok: false as const, error: error.message };
      throw error;
    }
  });
