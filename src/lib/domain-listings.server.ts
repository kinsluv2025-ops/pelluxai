/**
 * Listings shown to anyone visiting a domain marketplace. Only a published project's listings are
 * public; an unpublished (draft) project answers with an empty list so draft names and prices stay private.
 */
type ListingsDb = { from: (table: string) => any };

export const PUBLIC_LISTING_COLUMNS = "id,name,price_cents,renewal_price_cents,description,category,status,is_demo";

export async function publicDomainListings(db: ListingsDb, projectId: string): Promise<{ listings: unknown[]; published: boolean }> {
  const { data: project, error: projectError } = await db.from("projects").select("is_published").eq("id", projectId).maybeSingle();
  if (projectError) throw new Error("Could not load domains");
  if (project?.is_published !== true) return { listings: [], published: false };
  const { data, error } = await db.from("domain_listings").select(PUBLIC_LISTING_COLUMNS).eq("project_id", projectId).order("created_at");
  if (error) throw new Error("Could not load domains");
  return { listings: data ?? [], published: true };
}
