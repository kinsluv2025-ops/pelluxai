import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AdminRole = "SUPER_ADMIN" | "ADMIN" | "SUPPORT" | "MODERATOR" | "ANALYST";

const READ_ROLES: AdminRole[] = ["SUPER_ADMIN", "ADMIN", "SUPPORT", "MODERATOR", "ANALYST"];
const WRITE_ROLES: AdminRole[] = ["SUPER_ADMIN", "ADMIN"];

/**
 * SECURITY: roles come from the database (user_roles), never from the client.
 * Every admin function calls this before touching privileged data.
 */
async function requireAdmin(
  context: { supabase: any; userId: string },
  allowed: AdminRole[] = READ_ROLES,
) {
  const { data, error } = await context.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", context.userId);
  if (error) throw new Error("Not authorized.");
  const roles: AdminRole[] = (data ?? []).map((r: { role: AdminRole }) => r.role);
  const role = roles.find((r) => allowed.includes(r));
  if (!role) throw new Error("Not authorized.");
  return { role, roles };
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function audit(
  adminUserId: string,
  action: string,
  targetType: string | null,
  targetId: string | null,
  metadata: Record<string, unknown> = {},
) {
  const db = await admin();
  await db.from("admin_audit_logs").insert({
    admin_user_id: adminUserId,
    action,
    target_type: targetType,
    target_id: targetId,
    metadata: metadata as never,
  });
}

async function countOf(table: string, since?: string) {
  const db = await admin();
  let q = db.from(table as never).select("*", { count: "exact", head: true });
  if (since) q = q.gte("created_at", since);
  const { count } = await q;
  return count ?? 0;
}

export const getMyAdminRoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.from("user_roles").select("role");
    return { roles: ((data ?? []) as Array<{ role: AdminRole }>).map((r) => r.role) };
  });

export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { role } = await requireAdmin(context as never);
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const db = await admin();
    const [users, newUsers, conversations, messages, projects, generations, usage, errors] =
      await Promise.all([
        countOf("profiles"),
        countOf("profiles", dayAgo),
        countOf("conversations"),
        countOf("messages"),
        countOf("projects"),
        countOf("generations"),
        countOf("api_usage"),
        countOf("error_logs", dayAgo),
      ]);
    const { count: images } = await db
      .from("generations")
      .select("*", { count: "exact", head: true })
      .eq("type", "image");
    const { count: videos } = await db
      .from("generations")
      .select("*", { count: "exact", head: true })
      .eq("type", "video");

    return {
      role,
      users,
      newUsers,
      conversations,
      messages,
      projects,
      generations,
      images: images ?? 0,
      videos: videos ?? 0,
      aiRequests: usage,
      recentErrors: errors,
    };
  });

export const adminListUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { search?: string }) =>
    z.object({ search: z.string().max(120).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    let q = db
      .from("profiles")
      .select("id, display_name, suspended, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (data.search) q = q.ilike("display_name", `%${data.search}%`);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const adminSetSuspended = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; suspended: boolean }) =>
    z.object({ userId: z.string().uuid(), suspended: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const db = await admin();
    const { error } = await db
      .from("profiles")
      .update({ suspended: data.suspended })
      .eq("id", data.userId);
    if (error) throw new Error(error.message);
    await audit(
      context.userId,
      data.suspended ? "USER_SUSPENDED" : "USER_UNSUSPENDED",
      "user",
      data.userId,
    );
    return { ok: true };
  });

export const adminListTable = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { table: string }) =>
    z
      .object({
        table: z.enum([
          "conversations",
          "projects",
          "generations",
          "api_usage",
          "error_logs",
          "admin_audit_logs",
        ]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    // Conversation bodies stay private: metadata only.
    const columns: Record<string, string> = {
      conversations: "id, user_id, title, model, updated_at",
      projects: "id, user_id, name, description, updated_at",
      generations: "id, user_id, type, provider, model, status, created_at",
      api_usage: "id, user_id, provider, model, operation, created_at",
      error_logs: "id, user_id, service, severity, message, created_at",
      admin_audit_logs: "id, admin_user_id, action, target_type, target_id, created_at",
    };
    const { data: rows, error } = await db
      .from(data.table as never)
      .select(columns[data.table]!)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return JSON.parse(JSON.stringify(rows ?? [])) as Array<Record<string, string | number | boolean | null>>;
  });

export const adminProviders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { providerStatus } = await import("@/lib/ai/providers.server");
    // Configured / not configured only — secret values are never returned.
    return providerStatus();
  });
