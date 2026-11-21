type FileRow = { path: string; content: string };

/** Versions are BEFORE snapshots: the next snapshot (or live files) is AFTER. */
export async function loadBuildChanges(client: { from: (table: string) => any }, projectId: string, versionId?: string) {
  let query = client.from("project_versions").select("id, version_number, description").eq("project_id", projectId);
  if (versionId) query = query.eq("id", versionId);
  const { data: selected, error } = await query.order("version_number", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!selected) return { versionId: null as string | null, description: "", files: [] as { path: string; before: string; after: string; type: string }[] };

  const { data: next, error: nextError } = await client.from("project_versions").select("id")
    .eq("project_id", projectId).gt("version_number", selected.version_number)
    .order("version_number", { ascending: true }).limit(1).maybeSingle();
  if (nextError) throw nextError;
  const beforeQuery = client.from("project_version_files").select("path, content").eq("version_id", selected.id);
  const afterQuery = next
    ? client.from("project_version_files").select("path, content").eq("version_id", next.id)
    : client.from("project_files").select("path, content").eq("project_id", projectId);
  const [beforeResult, afterResult] = await Promise.all([beforeQuery, afterQuery]);
  if (beforeResult.error) throw beforeResult.error;
  if (afterResult.error) throw afterResult.error;
  const asMap = (rows: FileRow[] | null) => new Map((rows ?? []).map((r) => [r.path, r.content ?? ""]));
  const before = asMap(beforeResult.data), after = asMap(afterResult.data);
  const files: { path: string; before: string; after: string; type: string }[] = [];
  for (const path of new Set([...before.keys(), ...after.keys()])) {
    const b = before.get(path), a = after.get(path);
    if (b === a) continue;
    const type = b === undefined ? "CREATE_FILE" : a === undefined ? "DELETE_FILE" : "UPDATE_FILE";
    const big = (b?.length ?? 0) + (a?.length ?? 0) > 200_000;
    files.push({ path, before: big ? "" : b ?? "", after: big ? "(file too large to show)" : a ?? "", type });
    if (files.length >= 40) break;
  }
  return { versionId: selected.id as string, description: selected.description ?? "", files };
}