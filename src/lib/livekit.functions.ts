import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Current developer plan status for the signed-in user. */
export const getMyDevSubscription = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { DEV_PLAN } = await import("@/lib/livekit.server");
    const { data } = await context.supabase
      .from("developer_subscriptions")
      .select("status, current_period_end")
      .maybeSingle();
    const active =
      data?.status === "active" &&
      (!data.current_period_end || new Date(data.current_period_end).getTime() > Date.now());
    return {
      plan: { name: DEV_PLAN.name, price: DEV_PLAN.price, interval: DEV_PLAN.interval },
      status: data?.status ?? "none",
      renewsAt: data?.current_period_end ?? null,
      active,
    };
  });

/** Starts a monthly Stripe subscription checkout. */
export const startDevSubscription = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { returnUrl?: string }) =>
    z.object({ returnUrl: z.string().url().max(400).optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { DEV_PLAN } = await import("@/lib/livekit.server");
    const { stripeRequest, StripeNotConfiguredError } = await import("@/lib/stripe.server");
    const { SITE_URL } = await import("@/lib/site");
    const base = data.returnUrl?.replace(/\/$/, "") || SITE_URL;
    try {
      const session = await stripeRequest<{ url?: string }>("/checkout/sessions", {
        mode: "subscription",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(DEV_PLAN.amountCents),
        "line_items[0][price_data][recurring][interval]": DEV_PLAN.interval,
        "line_items[0][price_data][product_data][name]": `${DEV_PLAN.name} — live voice & video`,
        success_url: `${base}/developer?plan=success`,
        cancel_url: `${base}/developer?plan=cancelled`,
        client_reference_id: context.userId,
        "metadata[user_id]": context.userId,
        "metadata[kind]": "dev_subscription",
        "subscription_data[metadata][user_id]": context.userId,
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
      return { ok: false as const, error: "Subscribe to the monthly developer plan to open live rooms." };
    }
    try {
      return { ok: true as const, ...(await issueRoomToken(context.userId, data.room)) };
    } catch (error) {
      if (error instanceof LiveKitNotConfiguredError) return { ok: false as const, error: error.message };
      throw error;
    }
  });
