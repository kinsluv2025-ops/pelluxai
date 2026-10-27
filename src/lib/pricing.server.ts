// Admin-editable prices. Stored as one JSON row; anything missing falls back
// to the defaults below so checkout never breaks.

export interface PackPrice {
  id: "micro" | "starter" | "pro" | "developer";
  name: string;
  credits: number;
  amountCents: number;
  /** Optional Stripe buy button for this pack. */
  buttonId?: string | undefined;
}

export interface CreditCosts {
  chat: number;
  image: number;
  video: number;
  sandbox: number;
}

export interface Pricing {
  packs: PackPrice[];
  devMonthCents: number;
  devYearCents: number;
  trialDays: number;
  /** Optional Stripe buy button for the live plan (with trial). */
  devButtonId?: string | undefined;
  /** Free credits every account gets each day. */
  dailyFreeCredits: number;
  /** Credits charged per action. */
  creditCosts: CreditCosts;
}

export const DEFAULT_CREDIT_COSTS: CreditCosts = { chat: 1, image: 8, video: 60, sandbox: 3 };

export const DEFAULT_PRICING: Pricing = {
  packs: [
    { id: "micro", name: "Micro Pack", credits: 500, amountCents: 299, buttonId: "buy_btn_1UReqxFpgmZLKYJPpJFD5AL8" },
    { id: "starter", name: "Starter Pack", credits: 1500, amountCents: 599, buttonId: "" },
    { id: "pro", name: "Pro Creator", credits: 3000, amountCents: 2499, buttonId: "" },
    { id: "developer", name: "Developer Pack", credits: 7500, amountCents: 4999, buttonId: "" },
  ],
  devMonthCents: 1800,
  devYearCents: 18000,
  trialDays: 3,
  devButtonId: "buy_btn_1URe6fFpgmZLKYJP3sIUkTez",
  dailyFreeCredits: 15,
  creditCosts: DEFAULT_CREDIT_COSTS,
};

export function formatUsd(cents: number) {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export async function getPricing(): Promise<Pricing> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin.from("pricing_settings").select("data").eq("id", 1).maybeSingle();
    const saved = (data?.data ?? {}) as Partial<Pricing>;
    return {
      packs: DEFAULT_PRICING.packs.map((d) => ({ ...d, ...(saved.packs ?? []).find((p) => p.id === d.id), id: d.id })),
      devMonthCents: saved.devMonthCents ?? DEFAULT_PRICING.devMonthCents,
      devYearCents: saved.devYearCents ?? DEFAULT_PRICING.devYearCents,
      trialDays: saved.trialDays ?? DEFAULT_PRICING.trialDays,
      devButtonId: saved.devButtonId ?? DEFAULT_PRICING.devButtonId,
      dailyFreeCredits: saved.dailyFreeCredits ?? DEFAULT_PRICING.dailyFreeCredits,
      creditCosts: { ...DEFAULT_CREDIT_COSTS, ...(saved.creditCosts ?? {}) },
    };
  } catch {
    return DEFAULT_PRICING;
  }
}

/** Reads the raw settings blob so saves can keep keys owned by other panels (e.g. connectors). */
export async function readSettingsBlob(): Promise<Record<string, unknown>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("pricing_settings").select("data").eq("id", 1).maybeSingle();
  return (data?.data ?? {}) as Record<string, unknown>;
}

export async function writeSettingsBlob(blob: Record<string, unknown>) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("pricing_settings")
    .upsert({ id: 1, data: blob as never, updated_at: new Date().toISOString() });
  if (error) throw new Error("Could not save settings.");
}

export async function savePricing(p: Pricing) {
  const current = await readSettingsBlob();
  await writeSettingsBlob({ ...current, ...p });
}

export async function getDevPlans() {
  const p = await getPricing();
  return {
    trialDays: p.trialDays,
    plans: {
      month: { id: "livekit_month", name: "Pellux Live Developer", amountCents: p.devMonthCents, price: formatUsd(p.devMonthCents), interval: "month" as const },
      year: { id: "livekit_year", name: "Pellux Live Developer (yearly)", amountCents: p.devYearCents, price: formatUsd(p.devYearCents), interval: "year" as const },
    },
  };
}
