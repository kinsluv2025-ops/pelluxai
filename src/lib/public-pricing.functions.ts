import { createServerFn } from "@tanstack/react-start";

/** Public, read-only price list for the /pricing page (no secrets included). */
export const getPublicPricing = createServerFn({ method: "GET" }).handler(async () => {
  const { getPricing } = await import("@/lib/pricing.server");
  const p = await getPricing();
  return {
    packs: p.packs.map((x) => ({ id: x.id, name: x.name, credits: x.credits, amountCents: x.amountCents })),
    devMonthCents: p.devMonthCents,
    devYearCents: p.devYearCents,
    trialDays: p.trialDays,
    dailyFreeCredits: p.dailyFreeCredits,
    creditCosts: p.creditCosts,
  };
});
