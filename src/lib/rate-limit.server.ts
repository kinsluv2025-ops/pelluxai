// Best-effort in-memory rate-limit foundation. Workers are stateless, so this
// is abuse dampening, not a hard guarantee; durable limits belong in the DB.
const buckets = new Map<string, { count: number; resetAt: number }>();

export class RateLimitError extends Error {
  constructor(public readonly retryAfterMs: number) {
    super("Rate limit reached. Please slow down and try again in a minute.");
  }
}

export function checkRateLimit(key: string, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (bucket.count >= limit) {
    throw new RateLimitError(Math.max(1, bucket.resetAt - now));
  }
  bucket.count += 1;
}
