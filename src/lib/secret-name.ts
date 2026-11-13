/** Secret names look like env vars: STRIPE_SECRET_KEY. */
export const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
export function normalizeSecretName(raw: string) {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_");
}
/** Display-only mask: never shows more than the first 4 characters. */
export function maskSecret(value: string) {
  return value.length <= 8 ? "••••••••" : `${value.slice(0, 4)}••••••••`;
}
