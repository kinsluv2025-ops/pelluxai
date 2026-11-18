type SubmissionResult = { ok: boolean; retryAfterMs?: number };

/** Retry only an explicit pre-charge deferral, never an ambiguous transport/provider failure. */
export async function submitVideoPart<T extends SubmissionResult>(
  submit: () => Promise<T>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  for (;;) {
    const result = await submit();
    if (result.ok || !result.retryAfterMs || !Number.isFinite(result.retryAfterMs)) return result;
    await wait(Math.max(1, result.retryAfterMs) + 250);
  }
}