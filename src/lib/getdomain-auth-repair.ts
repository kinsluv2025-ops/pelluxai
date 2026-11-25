const AUTH_SECTION = "// All GetDomain auth entry points use the same visible, closable popup.";

/** Replace only the shared auth section; keep the customer's existing page and scripts intact. */
export function repairGetDomainAuthScript(source: string, recovery: string): string {
  const position = source.indexOf(AUTH_SECTION);
  if (position < 0 || !recovery.startsWith(AUTH_SECTION)) throw new Error("GetDomain auth section was not found; no files changed.");
  return source.slice(0, position) + recovery;
}