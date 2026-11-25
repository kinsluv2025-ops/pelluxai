import { z } from "zod";

export const transferRequestSchema = z.object({
  domain: z.string().trim().toLowerCase().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a domain name without https:// or a path"),
  currentRegistrar: z.string().trim().min(1, "Enter the current registrar").max(100)
    .refine(value => !/^get\s*domain(?:\.com)?$/i.test(value), "This offer is for transfers from another registrar"),
});
export const transferRequestStatusSchema = z.enum(["New", "Under review", "Contacted", "Closed"]);
export const TRANSFER_OFFER = { offer_percent: 20, offer_scope: "transfer_and_first_year" } as const;

export function transferOfferAmounts(transferFeeCents: number, firstYearCents: number) {
  const cents = z.number().int().min(0).max(100_000_000);
  const transferDiscount = Math.round(cents.parse(transferFeeCents) * TRANSFER_OFFER.offer_percent / 100);
  const firstYearDiscount = Math.round(cents.parse(firstYearCents) * TRANSFER_OFFER.offer_percent / 100);
  return { transferDiscount, firstYearDiscount, totalCents: transferFeeCents + firstYearCents - transferDiscount - firstYearDiscount };
}