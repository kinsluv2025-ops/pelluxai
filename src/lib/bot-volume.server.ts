// Read-only exchange reconciliation. It never places, cancels or changes an order.
type Scope = { project_id: string; account_id: string };
type Lb = typeof import("./lbank.server");
type Config = Record<string, string | undefined>;
type Order = { id: string; s: string; t: string; at: number };
export type Fill = { symbol: string; order_id: string; trade_id: string; side: "buy" | "sell"; qty: string; notional: string; filled_at: string };
const HOUR = 3_600_000;

/** Only identities created by the runner can become bot volume; hand-placed orders are excluded. */
export async function registerBotOrders(db: any, scope: Scope, orders: Order[]) {
  const unique = new Map<string, Order>();
  for (const o of orders) {
    if (o.id && o.s && (o.t === "buy" || o.t === "sell") && Number.isFinite(o.at)) unique.set(`${o.s}:${o.id}`, o);
  }
  const rows = [...unique.values()].map(o => ({ ...scope, symbol: o.s, order_id: o.id, side: o.t, placed_at: new Date(o.at).toISOString() }));
  if (!rows.length) return;
  const { error } = await db.from("project_bot_orders").upsert(rows, { onConflict: "project_id,account_id,symbol,order_id", ignoreDuplicates: true });
  if (error) throw new Error("Could not record bot order identities.");
}

/** Strictly accept real transaction records, never an accepted-order acknowledgement. */
export function parseLbankFills(answer: any, symbol: string): Fill[] {
  if (!(answer?.result === true || answer?.result === "true") || !Array.isArray(answer?.data)) throw new Error("LBank could not return confirmed fills. Refresh to retry; no orders were changed.");
  return answer.data.map((r: any) => {
    const side = r?.isBuyer === true || r?.isBuyer === "true" ? "buy" : r?.isBuyer === false || r?.isBuyer === "false" ? "sell" : null;
    const qty = Number(r?.qty), notional = Number(r?.quoteQty), at = Number(r?.time);
    if (r?.symbol !== symbol || !r?.id || !r?.orderId || !side || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(notional) || notional <= 0 || !Number.isFinite(at) || at <= 0 || at > 8.64e15) throw new Error("LBank returned an unreadable fill record. No estimated volume was used.");
    return { symbol, order_id: String(r.orderId), trade_id: String(r.id), side, qty: String(r.qty), notional: String(r.quoteQty), filled_at: new Date(at).toISOString() };
  });
}

// LBank's documented history dates use UTC+8, rather than UTC or the viewer's local time.
export const lbankHistoryDate = (at: number) => new Date(at + 8 * HOUR).toISOString().slice(0, 19).replace("T", " ");

/** Bounded, paginated 24/48h read. A truncated or failed read must not masquerade as zero fills. */
export async function readLbankFills(lb: Lb, cfg: Config, symbol: string, hours: number, now = Date.now()): Promise<Fill[]> {
  if (hours > 48) throw new Error("Confirmed fill refresh supports up to 48 hours. Choose 24 hours.");
  if (!cfg["lbank_api_key"] || !cfg["lbank_secret_key"]) throw new Error("Save your LBank keys before reading confirmed fills.");
  const start = now - hours * HOUR;
  const rows = new Map<string, Fill>();
  let cursor = "";
  for (let page = 0; page < 50; page++) {
    let response: any;
    try {
      response = await lb.lbankSignedPost("/v2/supplement/transaction_history.do", cfg["lbank_api_key"], cfg["lbank_secret_key"], {
        symbol, startTime: lbankHistoryDate(start), endTime: lbankHistoryDate(now), limit: "100", ...(cursor ? { fromId: cursor } : {}),
      }, lb.proxyFromConfig(cfg));
    } catch { throw new Error("Could not reach LBank's fill history. Refresh to retry; no orders were changed."); }
    const fills = parseLbankFills(response, symbol);
    for (const fill of fills) {
      const at = Date.parse(fill.filled_at);
      if (at >= start && at <= now) rows.set(fill.trade_id, fill);
    }
    if (fills.length < 100) return [...rows.values()];
    const next = fills[fills.length - 1]?.trade_id;
    if (!next || next === cursor) throw new Error("LBank did not advance its fill history. Refresh to retry; volume was not estimated.");
    cursor = next;
  }
  throw new Error("Fill history exceeds the refresh limit. No incomplete volume total was shown.");
}

export async function confirmedBotVolume(db: any, lb: Lb, scope: Scope, cfg: Config, tracked: Order[], hours: number) {
  await registerBotOrders(db, scope, tracked);
  const symbol = (cfg["symbol"] || "ghd_usdt").toLowerCase();
  const fills = await readLbankFills(lb, cfg, symbol, hours);
  const ids = [...new Set(fills.map(f => f.order_id))];
  if (ids.length) {
    const own = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data: known, error } = await db.from("project_bot_orders").select("order_id,side").match({ ...scope, symbol }).in("order_id", ids.slice(i, i + 100));
      if (error) throw new Error("Could not verify which fills belong to this bot.");
      for (const o of known ?? []) own.set(o.order_id, o.side);
    }
    const rows = fills.filter(f => own.get(f.order_id) === f.side).map(f => ({ ...scope, ...f }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error: writeError } = await db.from("project_bot_fills").upsert(rows.slice(i, i + 100), { onConflict: "project_id,account_id,symbol,trade_id", ignoreDuplicates: true });
      if (writeError) throw new Error("Could not save confirmed fill records. Refresh to retry.");
    }
  }
  const { data, error } = await db.rpc("project_fn_confirmed_volume", { _project_id: scope.project_id, _account_id: scope.account_id, _hours: hours });
  if (error) throw new Error("Could not calculate confirmed fill totals.");
  return data ?? [];
}