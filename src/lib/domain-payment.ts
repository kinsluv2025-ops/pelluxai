export function paidDomainSession(session: Record<string, unknown>) {
  const metadata = session["metadata"] as Record<string, string> | undefined;
  if (!metadata?.["domain_order_id"] || session["payment_status"] !== "paid") return null;
  return {
    p_order: metadata["domain_order_id"],
    p_session: String(session["id"] ?? ""),
    p_amount: Number(session["amount_total"] ?? 0),
    p_currency: String(session["currency"] ?? ""),
  };
}