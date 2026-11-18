// Which email switch in Settings → Notifications controls each alert kind.
export const EMAIL_PREF_BY_KIND = {
  publish: "email_publish",
  domain: "email_publish",
  build: "email_builds",
  credits: "email_credits",
  security: "email_security",
  product: "email_product",
};

export const EMAIL_DEFAULTS = {
  email_builds: true,
  email_publish: true,
  email_credits: true,
  email_security: true,
  email_product: false,
};

/** True when this alert kind should be emailed given the saved prefs (null = defaults). */
export function shouldEmail(kind, prefs) {
  const key = EMAIL_PREF_BY_KIND[kind];
  if (!key) return false;
  const merged = { ...EMAIL_DEFAULTS, ...(prefs || {}) };
  return merged[key] === true;
}

/** Low-credit alert fires only when a spend crosses below the threshold. */
export const LOW_CREDIT_THRESHOLD = 5;
export function crossedLowCredit(before, after) {
  return before >= LOW_CREDIT_THRESHOLD && after < LOW_CREDIT_THRESHOLD;
}
