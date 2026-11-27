/** Client-safe helpers for the automatic backend setup checklist. */
export type SetupStatus = "ok" | "fixed" | "warning" | "failed" | "skipped";
export type SetupStep = { id: string; label: string; status: SetupStatus; detail: string };

// Private-key shapes that must never be in app files the browser receives.
const LEAK_PATTERNS: RegExp[] = [
  /sk_live_[A-Za-z0-9]{10,}/, /sk_test_[A-Za-z0-9]{10,}/, /whsec_[A-Za-z0-9]{10,}/, /re_[A-Za-z0-9]{20,}/,
  /sb_secret_[A-Za-z0-9_-]{10,}/, /SUPABASE_SERVICE_ROLE_KEY\s*[=:]\s*["']?ey/, /-----BEGIN (RSA |EC )?PRIVATE KEY-----/,
  /xai-[A-Za-z0-9]{20,}/, /AIza[0-9A-Za-z_-]{30,}/,
];

/** Paths of app files that appear to contain a private key. */
export function findLeakedSecrets(files: { path: string; content: string | null }[]): string[] {
  return files.filter((f) => f.content && LEAK_PATTERNS.some((p) => p.test(f.content!))).map((f) => f.path);
}

/** Tables with no access rule yet; these get owner-only defaults so nothing is open by accident. */
export function tablesMissingRules(tables: { table: string }[], rules: { table_name: string }[]): string[] {
  const have = new Set(rules.map((r) => r.table_name));
  return tables.map((t) => t.table).filter((t) => /^[a-z_][a-z0-9_]{0,62}$/.test(t) && !have.has(t));
}

export function overallStatus(steps: SetupStep[]): "ready" | "attention" | "failed" {
  if (steps.some((s) => s.status === "failed")) return "failed";
  if (steps.some((s) => s.status === "warning")) return "attention";
  return "ready";
}
