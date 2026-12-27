// Staff roles handed out by an account that is currently suspended are not honoured.
// The database helpers (extensions.is_admin / has_role) apply the same rule for direct reads.
type RoleRow = { created_by?: string | null };

/** Returns only the role rows whose issuer is not suspended. Throws when the check cannot run. */
export async function activeRoleRows<T extends RoleRow>(db: any, userId: string, rows: T[]): Promise<T[]> {
  const issuers = [...new Set(rows.map((r) => r.created_by).filter((id): id is string => Boolean(id) && id !== userId))];
  if (!issuers.length) return rows;
  const { data, error } = await db.from("profiles").select("id").in("id", issuers).eq("suspended", true);
  if (error) throw new Error("Could not check who issued this role.");
  const suspended = new Set(((data ?? []) as Array<{ id: string }>).map((p) => p.id));
  return rows.filter((r) => !r.created_by || !suspended.has(r.created_by));
}
