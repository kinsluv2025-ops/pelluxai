// Credit accounting. Free users get a daily allowance that resets every day;
// anything beyond that spends purchased credits. All maths happens inside the
// `spend_credits` database function so concurrent requests cannot double-spend.

export const DAILY_FREE_CREDITS = 15;

/** Credits charged per action. */
export const CREDIT_COSTS = {
  chat: 1,
  image: 8,
  video: 60,
  sandbox: 3,
} as const;

export type CreditAction = keyof typeof CREDIT_COSTS;

/** Video is paid-only: the daily free allowance can never cover it. */
const FREE_ALLOWED: Record<CreditAction, boolean> = {
  chat: true,
  image: true,
  video: false,
  sandbox: true,
};

export const CREDIT_PACKS = [
  { id: "micro", name: "Micro Pack", credits: 500, amountCents: 299 },
  { id: "starter", name: "Starter Pack", credits: 1500, amountCents: 599 },
  { id: "pro", name: "Pro Creator", credits: 3000, amountCents: 2499 },
  { id: "developer", name: "Developer Pack", credits: 7500, amountCents: 4999 },
] as const;

export type CreditPackId = (typeof CREDIT_PACKS)[number]["id"];

export function findPack(id: string) {
  return CREDIT_PACKS.find((p) => p.id === id) ?? null;
}

export class InsufficientCreditsError extends Error {
  status = 402;
  constructor(message = "You have run out of credits. Top up to keep creating.") {
    super(message);
  }
}

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export interface CreditBalance {
  daily: number;
  purchased: number;
  total: number;
  dailyAllowance: number;
}

/** Reads the balance, applying the daily reset first (spend of 0 credits). */
/** Live per-action costs and daily allowance (Admin-editable). */
export async function getCreditRules() {
  const { getPricing } = await import("@/lib/pricing.server");
  const p = await getPricing();
  return { costs: p.creditCosts as Record<CreditAction, number>, daily: p.dailyFreeCredits };
}

export async function readBalance(userId: string): Promise<CreditBalance> {
  const rules = await getCreditRules();
  const client = await db();
  const { data } = await (client as any).rpc("spend_credits_frac", {
    _user_id: userId,
    _amount: 0,
    _allow_free: true,
  });
  const row = Array.isArray(data) ? data[0] : null;
  const daily = row?.daily_credits ?? 0;
  const purchased = (row?.purchased_credits ?? 0) + Number(row?.carry ?? 0);
  return { daily, purchased, total: daily + purchased, dailyAllowance: rules.daily };
}

/**
 * Charges the user for an action. Throws InsufficientCreditsError when the
 * balance cannot cover it, so callers can return a clean 402.
 */
export async function spendCredits(userId: string, action: CreditAction, amountOverride?: number): Promise<CreditBalance> {
  const rules = await getCreditRules();
  const amount = amountOverride ?? rules.costs[action] ?? CREDIT_COSTS[action];
  const client = await db();
  const { data, error } = await (client as any).rpc("spend_credits_frac", {
    _user_id: userId,
    _amount: amount,
    _allow_free: FREE_ALLOWED[action],
  });
  if (error) throw new Error("Could not check your credit balance. Please try again.");

  const row = Array.isArray(data) ? data[0] : null;
  if (!row?.ok) {
    throw new InsufficientCreditsError(
      action === "video"
        ? "Video generation needs purchased credits. Daily free credits do not cover video."
        : `You need ${amount} credits for this. Top up to keep creating.`,
    );
  }
  const daily = row.daily_credits ?? 0;
  const purchased = (row.purchased_credits ?? 0) + Number(row.carry ?? 0);
  const total = daily + purchased;
  const { crossedLowCredit } = await import("@/lib/notify-prefs.js");
  if (amount > 0 && crossedLowCredit(total + amount, total)) {
    void (await import("@/lib/notify.server")).notifyUser(
      userId,
      "credits",
      "Your credits are running low",
      `You have ${total} credit${total === 1 ? "" : "s"} left. Top up to keep creating.`,
      "/pricing",
    );
  }
  return { daily, purchased, total, dailyAllowance: rules.daily };
}

/**
 * Charges for several of the same action in one step, so a batch is either paid in full or not charged at all.
 */
export async function spendCreditsTimes(userId: string, action: CreditAction, times: number): Promise<CreditBalance> {
  const rules = await getCreditRules();
  const each = rules.costs[action] ?? CREDIT_COSTS[action];
  return spendCredits(userId, action, each * Math.max(1, Math.floor(times)));
}

/** Refunds credits after a failed job (goes back to the purchased bucket). */
export async function refundCredits(userId: string, action: CreditAction, amountOverride?: number) {
  try {
    const rules = await getCreditRules();
    const client = await db();
    const amount = amountOverride ?? rules.costs[action] ?? CREDIT_COSTS[action];
    if (amount <= 0) return;
    await (client as any).rpc("grant_credits_frac", { _user_id: userId, _amount: amount });
  } catch {
    /* refunds are best effort */
  }
}
