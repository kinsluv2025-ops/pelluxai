/** Only settled one-time checkout events can enter credit fulfillment. */
export function paidCreditCheckout(eventType: string | undefined, session: Record<string, unknown>): boolean {
  return (
    (eventType === "checkout.session.completed" || eventType === "checkout.session.async_payment_succeeded") &&
    session["mode"] === "payment" &&
    session["payment_status"] === "paid"
  );
}