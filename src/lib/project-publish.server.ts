// Owner-only publish and domain writes, kept apart from the request handlers so the
// same rules can be exercised against stand-in accounts without touching live projects.

type Db = { from(table: string): any };

export const NOT_OWNER_PUBLISH = "Only the project owner can publish this project.";
export const NOT_OWNER_UNPUBLISH = "Only the project owner can unpublish this project.";
export const NOT_OWNER_DOMAIN = "Only the project owner can change its domain.";

/** A write that matched no row was refused (not the owner, or the account is blocked): never report it as done. */
const changed = (rows: unknown) => Array.isArray(rows) && rows.length > 0;

export async function publishOwnedProject(db: Db, userId: string, input: { projectId: string; slug: string }, now = new Date()) {
  const { data: rows, error } = await db
    .from("projects")
    .update({ is_published: true, published_slug: input.slug, published_at: now.toISOString() })
    .eq("id", input.projectId)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    if (String(error.code) === "23505") throw new Error("That link name is taken. Try another.");
    throw new Error("Could not publish the project.");
  }
  if (!changed(rows)) throw new Error(NOT_OWNER_PUBLISH);
  return { slug: input.slug };
}

export async function unpublishOwnedProject(db: Db, userId: string, projectId: string) {
  const { data: rows, error } = await db
    .from("projects")
    .update({ is_published: false })
    .eq("id", projectId)
    .eq("user_id", userId)
    .select("id");
  if (error) throw new Error("Could not unpublish.");
  if (!changed(rows)) throw new Error(NOT_OWNER_UNPUBLISH);
  return { ok: true };
}

export async function saveOwnedProjectDomain(db: Db, userId: string, input: { projectId: string; domain: string | null }) {
  const { data: rows, error } = await db
    .from("projects")
    // The database clears the verified mark whenever the address changes; only the server's DNS check sets it.
    .update({ custom_domain: input.domain })
    .eq("id", input.projectId)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    if (String(error.code) === "23505") throw new Error("That domain is already used by another project.");
    throw new Error("Could not save the domain.");
  }
  if (!changed(rows)) throw new Error(NOT_OWNER_DOMAIN);
  // Saving a domain is not proof of ownership; Check DNS starts hosting.
  return { ok: true, hostingNote: input.domain ? "Check DNS to verify ownership before secure hosting starts." : null };
}

type PublishRow = {
  is_published: boolean | null;
  published_slug: string | null;
  published_at: string | null;
  custom_domain: string | null;
  custom_domain_verified: boolean | null;
};

/** What this account may see of a project's publish state, and whether it owns the project. */
export async function readPublishAccess(db: Db, userId: string, projectId: string) {
  const { data: row } = await db
    .from("projects")
    .select("is_published, published_slug, published_at, custom_domain, custom_domain_verified")
    .eq("id", projectId)
    .maybeSingle();
  const { data: owned } = await db.from("projects").select("id").eq("id", projectId).eq("user_id", userId).maybeSingle();
  return { row: (row ?? null) as PublishRow | null, owned: Boolean(owned) };
}
