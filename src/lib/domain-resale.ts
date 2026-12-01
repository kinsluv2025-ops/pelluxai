// Pure helpers for selling new domain registrations: owner price settings and Namecheap price parsing.
import { z } from "zod";

export const resaleSettingsSchema = z.object({
  enabled: z.boolean(),
  markupCents: z.number().int().min(0).max(100000),
  markupPercent: z.number().min(0).max(500),
  maxPriceCents: z.number().int().min(100).max(1000000),
  provider: z.enum(["namecheap", "porkbun", "porkbun_then_namecheap"]).default("namecheap"),
});
export type ResaleSettings = z.infer<typeof resaleSettingsSchema>;
export const DEFAULT_RESALE: ResaleSettings = { enabled: false, markupCents: 500, markupPercent: 0, maxPriceCents: 10000, provider: "namecheap" };
export const RESALE_SETTINGS_KEY = "DOMAIN_RESALE_SETTINGS";
export const RESALE_ORDER_PREFIX = "DOMAIN_RESALE_ORDER_";

export function readResaleSettings(raw: unknown): ResaleSettings {
  try { const p = resaleSettingsSchema.safeParse(typeof raw === "string" ? JSON.parse(raw) : raw); return p.success ? p.data : DEFAULT_RESALE; } catch { return DEFAULT_RESALE; }
}

/** Customer price in cents: (registrar cost + fixed markup) raised by the percent markup, rounded up. */
export function resalePriceCents(costUsd: number, s: ResaleSettings): number {
  const base = Math.round(costUsd * 100) + s.markupCents;
  return Math.ceil(base * (1 + s.markupPercent / 100));
}

/** One-year registration cost (price + ICANN fee) for a TLD from namecheap.users.getPricing. */
export function parseNamecheapPricing(xml: string): number | null {
  if (!/Status="OK"/i.test(xml)) return null;
  const tag = xml.match(/<Price\b[^>]*Duration="1"[^>]*DurationType="YEAR"[^>]*>/i)?.[0];
  if (!tag) return null;
  const n = (a: string) => Number(tag.match(new RegExp(`\\b${a}="([\\d.]+)"`, "i"))?.[1] ?? NaN);
  const price = Number.isFinite(n("YourPrice")) ? n("YourPrice") : n("Price");
  const extra = n("YourAdditonalCost");
  if (!Number.isFinite(price) || price <= 0) return null;
  return Math.round((price + (Number.isFinite(extra) ? extra : 0)) * 100) / 100;
}

export const contactSchema = z.object({ firstName: z.string().trim().min(1).max(60), lastName: z.string().trim().min(1).max(60), address1: z.string().trim().min(1).max(120), city: z.string().trim().min(1).max(60), state: z.string().trim().min(1).max(60), postalCode: z.string().trim().min(1).max(20), country: z.string().trim().regex(/^[A-Za-z]{2}$/, "Country must be a 2-letter code such as US").transform((x) => x.toUpperCase()), phone: z.string().trim().regex(/^\+\d{1,3}\.\d{4,14}$/, "Phone must look like +1.5555551234"), email: z.string().trim().email().max(200) });

export type ResaleRegistrar = "namecheap" | "porkbun";
/** Registrars to try, in order, for the owner's chosen selling provider. */
export function registrarOrder(provider: ResaleSettings["provider"] | undefined): ResaleRegistrar[] {
  if (provider === "porkbun") return ["porkbun"];
  if (provider === "porkbun_then_namecheap") return ["porkbun", "namecheap"];
  return ["namecheap"];
}
