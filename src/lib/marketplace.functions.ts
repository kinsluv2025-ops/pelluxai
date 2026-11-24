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
        "icon_url, logo_url, banner_url, in_marketplace, marketplace_category, marketplace_tags, marketplace_content, is_published, marketplace_price_cents, marketplace_currency, marketplace_contact",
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
      priceCents: row?.marketplace_price_cents ?? null,
      currency: row?.marketplace_currency ?? "USD",
      contact: row?.marketplace_contact ?? "",
    };
  });

export const MARKETPLACE_CURRENCIES = ["USD", "EUR", "GBP", "NGN", "USDT"] as const;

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
        priceCents: z.number().int().min(0).max(100_000_000).nullable(),
        currency: z.enum(MARKETPLACE_CURRENCIES),
        contact: z.string().trim().max(200),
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
        marketplace_price_cents: data.priceCents,
        marketplace_currency: data.currency,
        marketplace_contact: data.contact || null,
        marketplace_listed_at: data.inMarketplace
          ? (current.marketplace_listed_at ?? new Date().toISOString())
          : null,
      })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);
    if (error) throw new Error("Could not save the listing.");
    return { ok: true };
  });

/**
 * Owner-only: hands the whole project (files, versions, listing) to another
 * Pellux user identified by email, after a deal was agreed outside the app.
 */
export const transferProject = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) =>
    z.object({ projectId: z.string().uuid(), email: z.string().trim().toLowerCase().email() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: own } = await context.supabase
      .from("projects")
      .select("id")
      .eq("id", data.projectId)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!own) throw new Error("Only the project owner can transfer it.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let target: string | null = null;
    for (let page = 1; page <= 20 && !target; page++) {
      const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      const users = list?.users ?? [];
      // Auto-confirmed sign-ups carry email_confirmed_at without mailbox proof, so require
      // an email-link confirmation/invite or a provider-verified identity for this address.
      target =
        users.find((u) => {
          if (u.email?.toLowerCase() !== data.email) return false;
          const byEmail = Boolean(u.email_confirmed_at && (u.confirmation_sent_at || u.invited_at));
          const byProvider = (u.identities ?? []).some((i) => {
            const d = (i.identity_data ?? {}) as Record<string, unknown>;
            return i.provider !== "email" && d["email_verified"] === true &&
              String(d["email"] ?? "").toLowerCase() === data.email;
          });
          return byEmail || byProvider;
        })?.id ?? null;
      if (users.length < 1000) break;
    }
    if (!target) throw new Error("No Pellux account with a proven email uses that address. Ask them to sign in once with Google using that email, then try again.");
    if (target === context.userId) throw new Error("You already own this project.");
    const id = data.projectId;
    const { error } = await supabaseAdmin
      .from("projects")
      .update({ user_id: target, in_marketplace: false, marketplace_listed_at: null })
      .eq("id", id)
      .eq("user_id", context.userId);
    if (error) throw new Error("Transfer failed.");
    await supabaseAdmin.from("project_files").update({ user_id: target }).eq("project_id", id);
    const { data: versions } = await supabaseAdmin.from("project_versions").select("id").eq("project_id", id);
    await supabaseAdmin.from("project_versions").update({ user_id: target }).eq("project_id", id);
    const vids = (versions ?? []).map((v) => v.id);
    if (vids.length) await supabaseAdmin.from("project_version_files").update({ user_id: target }).in("version_id", vids);
    await supabaseAdmin.from("sandboxes").delete().eq("project_id", id);
    return { ok: true };
  });

/** Public: lists published projects their owners added to the Marketplace (safe columns only). */
export const listMarketplace = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("projects")
    .select(
      "id, name, description, icon_url, logo_url, banner_url, marketplace_category, marketplace_tags, marketplace_content, published_slug, marketplace_listed_at, marketplace_price_cents, marketplace_currency, marketplace_contact",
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
    priceCents: p.marketplace_price_cents,
    currency: p.marketplace_currency,
    contact: p.marketplace_contact,
  }));
});

export function formatPrice(cents: number | null, currency: string) {
  if (cents === null || cents === undefined) return null;
  if (cents === 0) return "Free";
  const n = (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: cents % 100 ? 2 : 0 });
  return `${n} ${currency}`;
}
