# Why Ghd trade 2 isn't trading on LBank

## What I found
Your bot in Ghd trade 2 is switched on and your LBank keys are saved. Even so, no trade has ever been recorded (the trade history is empty). There are four reasons:

1. **No order size gets through.** Your settings save "min order / max order" (2,000,000 to 5,000,000). The trading step only looks for a single "order size", so it stops every time with "no quantity".
2. **Wrong coin.** No trading pair is saved, so the bot falls back to BTC/USDT instead of your GHD coin.
3. **Prices get rounded to nothing.** GHD costs about 0.000001 USDT, but prices are cut to 6 decimals. Buy and sell prices would come out wrong or as 0.
4. **Nothing runs it on a schedule.** The trading step only runs while the app page is open and calling it. There is no background timer, so closing the page stops trading.

## What I'll change
1. Use your saved settings: pick a random order size between min and max order, and keep buy and sell prices within your min and max price.
2. Default the coin to `ghd_usdt` when none is set, and let you pick the pair in Settings.
3. Work out decimal places from the live price, so tiny prices like GHD's stay exact.
4. Add a background timer that runs every minute for every bot that's switched on, and save each run (including LBank's error code if an order is refused) so you can see it in the trade history.
5. Before going live, do one test run against your real LBank account that checks your balance and prices without placing an order, and show you the result.

## Technical details
- `src/routes/api/public/project-fn.$projectId.$name.ts` (bot-tick): read `min_order`/`max_order`/`min_price`/`max_price`/`symbol`, default the symbol to `ghd_usdt`, derive decimal places from the price, clamp prices to the band, and save rejected runs too, with `error_code`/`msg`.
- A new cron route under `/api/public/` that checks a shared secret, loops over the configs where `is_running=true`, runs the tick, and updates `last_cloud_tick`. It's scheduled every minute with pg_cron and pg_net.
- One dry run first, with no live orders until you confirm.
