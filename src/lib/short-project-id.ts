// Branded short IDs look like PLX-PROJECT-7DC253DB (first 8 hex chars of the project UUID).
export function parseShortProjectId(value: string): string | null {
  const m = /^PLX-PROJECT-([0-9a-f]{8})$/i.exec(value.trim());
  return m?.[1] ? m[1].toLowerCase() : null;
}

export function shortProjectIdRange(prefix: string): [string, string] {
  return [`${prefix}-0000-0000-0000-000000000000`, `${prefix}-ffff-ffff-ffff-ffffffffffff`];
}
