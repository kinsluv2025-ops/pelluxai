import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

/** Packs mirrored for the browser (safe, no secrets). */
export const PACKS = [
  {
    id: "micro",
    name: "Micro Pack",
    credits: 500,
    price: "$2.99",
    blurb: "A cheap way to try it: about 500 chats or 60 pictures.",
  },
  {
    id: "starter",
    name: "Starter Pack",
    credits: 1500,
    price: "$5.99",
    blurb: "Best value to start: about 1,500 chats or 180 pictures.",
  },
  {
    id: "pro",
    name: "Pro Creator",
    credits: 3000,
    price: "$24.99",
    blurb: "About 1,000 chats, 120 pictures and 15 videos.",
  },
  {
    id: "developer",
    name: "Developer Pack",
    credits: 7500,
    price: "$49.99",
    blurb: "Heavy daily use plus developer key access.",
  },
] as const;

/** Current balance for the signed-in user, after the daily reset. */
export const getMyCredits = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { readBalance, getCreditRules } = await import("@/lib/credits.server");
    const balance = await readBalance(context.userId);
    return { ...balance, costs: (await getCreditRules()).costs, userId: context.userId };
  });

/** Starts a Stripe Checkout session for a credit pack and returns its URL. */
export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { packId: string; returnUrl?: string }) =>
    z
      .object({
        packId: z.enum(["micro", "starter", "pro", "developer"]),
        returnUrl: z.string().url().max(400).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { getPricing } = await import("@/lib/pricing.server");
    const { stripeRequest, StripeNotConfiguredError } = await import("@/lib/stripe.server");


    const pack = (await getPricing()).packs.find((p) => p.id === data.packId);
    if (!pack) return { ok: false as const, error: "Unknown credit pack." };

    const { safeReturnBase } = await import("@/lib/site");
    const base = safeReturnBase(data.returnUrl);

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      const session = await stripeRequest<{ id: string; url?: string }>("/checkout/sessions", {
        mode: "payment",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(pack.amountCents),
        "line_items[0][price_data][product_data][name]": `${pack.name} — ${pack.credits} Pellux AI credits`,
        success_url: `${base}/chat?credits=success`,
        cancel_url: `${base}/chat?credits=cancelled`,
        "metadata[user_id]": context.userId,
        "metadata[pack_id]": pack.id,
        "metadata[credits]": String(pack.credits),
      });

      await supabaseAdmin.from("credit_purchases").insert({
        user_id: context.userId,
        pack_id: pack.id,
        credits: pack.credits,
        amount_cents: pack.amountCents,
        status: "pending",
        stripe_session_id: session.id,
      });

      if (!session.url) return { ok: false as const, error: "The payment service did not return a payment page." };
      return { ok: true as const, url: session.url };
    } catch (error) {
      if (error instanceof StripeNotConfiguredError) {
        return { ok: false as const, error: error.message };
      }
      console.error("[credits] checkout failed", error);
      return { ok: false as const, error: "Could not start the payment. Please try again." };
    }
  });

/** Purchase history for the signed-in user. */
export const listMyPurchases = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("credit_purchases")
      .select("id, pack_id, credits, amount_cents, status, created_at")
      .order("created_at", { ascending: false })
      .limit(25);
    return data ?? [];
  });

/** Current pack prices (public, no secrets). */
export const getCreditPacks = createServerFn({ method: "GET" }).handler(async () => {
  const { getPricing, formatUsd } = await import("@/lib/pricing.server");
  const p = await getPricing();
  return PACKS.map((b) => {
    const live = p.packs.find((x) => x.id === b.id)!;
    return {
      ...b,
      name: live.name,
      credits: live.credits,
      price: formatUsd(live.amountCents),
      buttonId: live.buttonId ?? "",
    };
  });
});
