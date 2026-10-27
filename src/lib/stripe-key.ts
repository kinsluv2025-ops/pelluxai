/** Credential format check only; never expose any part of a supplied value. */
export function isStripeSecretKey(value: string): boolean {
  return /^(?:sk|rk)_(?:live|test)_[A-Za-z0-9]+$/.test(value.trim());
}

export function selectStripeSecretKey(stored: string, fallback: string): string {
  if (isStripeSecretKey(stored)) return stored.trim();
  return isStripeSecretKey(fallback) ? fallback.trim() : "";
}