/**
 * Wraps a refund so one charge can be returned at most once, however many failure paths reach it
 * (a failed provider reply followed by a write to a stream the browser already closed, for example).
 */
export function refundOnce(refund: () => Promise<unknown>): () => Promise<void> {
  let claimed = false;
  return async () => {
    if (claimed) return;
    claimed = true;
    await refund();
  };
}
