import { describe, it, expect, vi, beforeEach } from 'vitest';

// A stand-in balance: one charge either fits in full or changes nothing, like the database function.
const account = { balance: 0, charges: [] };
vi.mock('@/integrations/supabase/client.server', () => ({
  supabaseAdmin: {
    rpc: async (name, args) => {
      if (name !== 'spend_credits_frac') return { data: null, error: null };
      account.charges.push(args._amount);
      if (args._amount > account.balance) return { data: [{ ok: false }], error: null };
      account.balance -= args._amount;
      return { data: [{ ok: true, daily_credits: account.balance, purchased_credits: 0, carry: 0 }], error: null };
    },
  },
}));
vi.mock('@/lib/pricing.server', () => ({ getPricing: async () => ({ creditCosts: { chat: 1, image: 8, video: 60, sandbox: 3 }, dailyFreeCredits: 15 }) }));
vi.mock('@/lib/notify.server', () => ({ notifyUser: async () => {} }));

const { spendCreditsTimes, InsufficientCreditsError } = await import('./credits.server');

beforeEach(() => { account.balance = 0; account.charges = []; });

describe('charging for a batch of pictures', () => {
  it('takes nothing when the balance covers one picture but not the two requested', async () => {
    account.balance = 10;
    await expect(spendCreditsTimes('u1', 'image', 2)).rejects.toBeInstanceOf(InsufficientCreditsError);
    expect(account.balance).toBe(10);
    expect(account.charges).toEqual([16]);
  });
  it('charges every picture in one step when the balance covers the batch', async () => {
    account.balance = 20;
    await spendCreditsTimes('u1', 'image', 2);
    expect(account.balance).toBe(4);
    expect(account.charges).toEqual([16]);
  });
});
