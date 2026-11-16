/** Free "Try to fix" error repairs each user gets per day (UTC). */
export const FREE_FIX_DAILY_LIMIT = 10;

/** Longest error text a free fix may send, so free fixes can't be used for big feature builds. */
export const FREE_FIX_MAX_CHARS = 4_000;

const PREFIXES = ["Fix this error:", "Fix this security issue:"];

/** Builds the exact request text a free fix sends. */
export function freeFixPrompt(kind: "error" | "security", problem: string): string {
  const head = kind === "security" ? PREFIXES[1] : PREFIXES[0];
  return `${head}\n${problem.trim().slice(0, FREE_FIX_MAX_CHARS - 200)}\n\nFind the cause and fix it with the smallest change. If something is missing from a file (an export, function, type or variable), check every other file that imports from it and restore ALL missing pieces in one go, not just the one named in the error.`;
}

/** Only short, error-fix shaped requests qualify for a free fix. */
export function isFreeFixRequest(instruction: string): boolean {
  if (instruction.length > FREE_FIX_MAX_CHARS) return false;
  return PREFIXES.some((p) => instruction.startsWith(p));
}

/** After this many "Try to fix" attempts on the same issue, offer the stronger Lovable AI fix. */
export const ESCALATE_AFTER_TRIES = 3;
export function shouldEscalate(tries: number): boolean {
  return tries >= ESCALATE_AFTER_TRIES;
}
/** Request text for an escalated fix (never qualifies as a free fix). */
export function escalatedFixPrompt(problem: string, tries: number): string {
  return `Escalated fix: this issue is still present after ${tries} repair attempts.\n${problem.trim().slice(0, FREE_FIX_MAX_CHARS)}\n\nRead every file involved (and every file that imports them), find the real root cause, and fix it fully. Previous small fixes did not work.`;
}
