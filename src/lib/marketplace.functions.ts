import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";

export const MARKETPLACE_CATEGORIES = [
  "Web apps",
  "AI & tools",
  "Trading & bots",
  "Crypto & wallets",
  "Games",
  "Business",
  "Portfolio",
  "Other",
] as const;

// Images are stored as small, client-resized data URLs.
const image = z
  .string()
  .max(900_000, "Image is too large.")
  .regex(/^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/, "Upload a PNG, JPG, WEBP, GIF or SVG image.")
  .nullable();

export const getProjectListing = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((input: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("projects")
      .select(
        "icon_url, logo_url, banner_url, in_marketplace, marketplace_category, marketplace_tags, marketplace_content, is_published",
      )
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .maybeSingle();
    return {
      iconUrl: row?.icon_url ?? null,
      logoUrl: row?.logo_url ?? null,
      bannerUrl: row?.banner_url ?? null,
      inMarketplace: Boolean(row?.in_marketplace),
      category: row?.marketplace_category ?? null,
      tags: (row?.marketplace_tags as string[] | null) ?? [],
      content: row?.marketplace_content ?? "",
      isPublished: Boolean(row?.is_published),
    };
  });

export const saveProjectListing = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) =>
    z
      .object({
        projectId: z.string().uuid(),
        iconUrl: image,
        logoUrl: image,
        bannerUrl: image,
        inMarketplace: z.boolean(),
        category: z.enum(MARKETPLACE_CATEGORIES).nullable(),
        tags: z.array(z.string().trim().min(1).max(24)).max(8),
        content: z.string().max(10_000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: current } = await context.supabase
      .from("projects")
      .select("is_published, in_marketplace, marketplace_listed_at")
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!current) throw new Error("Project not found.");
    if (data.inMarketplace && !current.is_published) {
      throw new Error("Publish the project first, then add it to the Marketplace.");
    }
    const { error } = await context.supabase
      .from("projects")
      .update({
        icon_url: data.iconUrl,
        logo_url: data.logoUrl,
        banner_url: data.bannerUrl,
        in_marketplace: data.inMarketplace,
        marketplace_category: data.category,
        marketplace_tags: data.tags,
        marketplace_content: data.content.trim() || null,
        marketplace_listed_at: data.inMarketplace
          ? (current.marketplace_listed_at ?? new Date().toISOString())
          : null,
      })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);
    if (error) throw new Error("Could not save the listing.");
    return { ok: true };
  });

/** Public: lists published projects their owners added to the Marketplace (safe columns only). */
export const listMarketplace = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("projects")
    .select(
      "id, name, description, icon_url, logo_url, banner_url, marketplace_category, marketplace_tags, marketplace_content, published_slug, marketplace_listed_at",
    )
    .eq("in_marketplace", true)
    .eq("is_published", true)
    .order("marketplace_listed_at", { ascending: false })
    .limit(60);
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    iconUrl: p.icon_url,
    logoUrl: p.logo_url,
    bannerUrl: p.banner_url,
    category: p.marketplace_category,
    tags: (p.marketplace_tags as string[] | null) ?? [],
    content: p.marketplace_content,
    slug: p.published_slug,
    listedAt: p.marketplace_listed_at,
  }));
});
