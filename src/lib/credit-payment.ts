/** Only settled one-time checkout events can enter credit fulfillment. */
export function paidCreditCheckout(eventType: string | undefined, session: Record<string, unknown>): boolean {
  return (
    (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") &&
    session["mode"] === "payment" &&
    session["payment_status"] === "paid"
  );
}
/**
 * A refund or dispute on a card payment: which payment it belongs to and what share of the money
 * went back. Disputes take the whole amount back, so they reverse every credit.
 */
export function creditReversal(eventType: string | undefined, obj: Record<string, unknown>): { paymentIntent: string; fraction: number } | null {
  const raw = obj["payment_intent"];
  const paymentIntent = typeof raw === "string" ? raw : String((raw as { id?: unknown } | null | undefined)?.id ?? "");
  if (!/^pi_[A-Za-z0-9_]+$/.test(paymentIntent)) return null;
  if (eventType === "charge.dispute.created" || eventType === "charge.dispute.funds_withdrawn") return { paymentIntent, fraction: 1 };
  if (eventType !== "charge.refunded") return null;
  const amount = Number(obj["amount"] ?? 0);
  const refunded = Number(obj["amount_refunded"] ?? 0);
  if (!(amount > 0) || !(refunded > 0)) return null;
  return { paymentIntent, fraction: Math.min(1, refunded / amount) };
}

/**
 * A subscription checkout unlocks access only once Stripe reports the first payment as paid, or reports that none is
 * due yet (a free trial). A delayed payment method completes checkout unpaid and unlocks on its later success event.
 */
export function settledSubscriptionCheckout(eventType: string, session: Record<string, unknown>): boolean {
  if (session["mode"] !== "subscription") return false;
  if (eventType === "checkout.session.async_payment_succeeded") return session["payment_status"] === "paid";
  if (eventType !== "checkout.session.completed") return false;
  return session["payment_status"] === "paid" || session["payment_status"] === "no_payment_required";
}
