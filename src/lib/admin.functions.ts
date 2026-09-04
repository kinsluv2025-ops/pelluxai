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
    const profiles = rows ?? [];

    const { data: roleRows } = await db.from("user_roles").select("user_id, role");
    const rolesByUser = new Map<string, AdminRole[]>();
    for (const r of (roleRows ?? []) as Array<{ user_id: string; role: AdminRole }>) {
      rolesByUser.set(r.user_id, [...(rolesByUser.get(r.user_id) ?? []), r.role]);
    }

    const { data: authList } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
    const emailById = new Map<string, string>();
    for (const u of authList?.users ?? []) emailById.set(u.id, u.email ?? "");

    return profiles.map((p) => ({
      ...p,
      email: emailById.get(p.id) ?? null,
      roles: rolesByUser.get(p.id) ?? [],
    }));
  });

const ROLE_VALUES = ["SUPER_ADMIN", "ADMIN", "SUPPORT", "MODERATOR", "ANALYST"] as const;

/** Grant or revoke an admin role. SUPER_ADMIN only. */
export const adminSetUserRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { userId: string; role: AdminRole; grant: boolean }) =>
    z
      .object({
        userId: z.string().uuid(),
        role: z.enum(ROLE_VALUES),
        grant: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    if (data.userId === context.userId && data.role === "SUPER_ADMIN" && !data.grant) {
      throw new Error("You cannot remove your own SUPER_ADMIN role.");
    }
    const db = await admin();
    if (data.grant) {
      const { error } = await db
        .from("user_roles")
        .insert({ user_id: data.userId, role: data.role, created_by: context.userId });
      if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    } else {
      const { error } = await db
        .from("user_roles")
        .delete()
        .eq("user_id", data.userId)
        .eq("role", data.role);
      if (error) throw new Error(error.message);
    }
    await audit(context.userId, data.grant ? "ROLE_GRANTED" : "ROLE_REVOKED", "user", data.userId, {
      role: data.role,
    });
    return { ok: true };
  });

/**
 * Invite a new staff member by email. No password is ever set here — the user
 * receives an invite link and chooses their own password.
 */
export const adminInviteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { email: string; role?: AdminRole | "NONE" }) =>
    z
      .object({
        email: z.string().email().max(200),
        role: z.enum([...ROLE_VALUES, "NONE"]).default("NONE"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const db = await admin();
    const email = data.email.trim().toLowerCase();

    const { data: existing } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
    let userId = existing?.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
    let invited = false;

    if (!userId) {
      const { data: created, error } = await db.auth.admin.inviteUserByEmail(email);
      if (error || !created?.user) throw new Error(error?.message ?? "Could not invite user.");
      userId = created.user.id;
      invited = true;
    }

    if (data.role !== "NONE") {
      const { error } = await db
        .from("user_roles")
        .insert({ user_id: userId, role: data.role, created_by: context.userId });
      if (error && !error.message.includes("duplicate")) throw new Error(error.message);
    }

    await audit(context.userId, invited ? "USER_INVITED" : "ROLE_GRANTED", "user", userId, {
      email,
      role: data.role,
    });
    return { ok: true, userId, invited };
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
    const { providerStatus, readProviderSettings } = await import("@/lib/ai/providers.server");
    // Configured / not configured plus admin settings.
    // SECURITY: key material is never read here and never returned.
    const status = providerStatus();
    const settings = await readProviderSettings();
    return (["text", "image", "video"] as const).map((kind) => ({
      kind,
      provider: status[kind].provider,
      configured: status[kind].configured,
      enabled: settings[kind].enabled,
      defaultModel: settings[kind].default_model ?? status[kind].defaultModel,
    }));
  });

export const adminUpdateProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { kind: string; enabled: boolean; defaultModel: string }) =>
    z
      .object({
        kind: z.enum(["text", "image", "video"]),
        enabled: z.boolean(),
        defaultModel: z.string().min(1).max(80).regex(/^[a-zA-Z0-9._\/-]+$/, "Invalid model id"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const db = await admin();
    const { data: before } = await db
      .from("provider_settings")
      .select("enabled, default_model")
      .eq("kind", data.kind)
      .maybeSingle();

    const { error } = await db.from("provider_settings").upsert({
      kind: data.kind,
      enabled: data.enabled,
      default_model: data.defaultModel,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);

    await audit(context.userId, "PROVIDER_SETTINGS_UPDATED", "provider", data.kind, {
      before: before ?? null,
      after: { enabled: data.enabled, default_model: data.defaultModel },
    });
    return { ok: true };
  });

/**
 * Phase 2 sandbox controls. Real execution runs in a separate isolated
 * service; the admin action is always recorded here so it stays traceable.
 */
export const adminSandboxAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { sandboxId: string; action: string; reason?: string }) =>
    z
      .object({
        sandboxId: z.string().min(1).max(120),
        action: z.enum(["STOP", "DESTROY"]),
        reason: z.string().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    await audit(context.userId, `SANDBOX_${data.action}`, "sandbox", data.sandboxId, {
      reason: data.reason ?? null,
    });
    return { ok: true, recorded: true };
  });

/** Filterable audit-log query used by the /admin audit view (and its CSV export). */
export const adminListAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (input: {
      search?: string;
      action?: string;
      targetType?: string;
      adminUserId?: string;
      from?: string;
      to?: string;
      limit?: number;
    }) =>
      z
        .object({
          search: z.string().max(200).optional(),
          action: z.string().max(80).optional(),
          targetType: z.string().max(40).optional(),
          adminUserId: z.string().uuid().optional(),
          from: z.string().datetime().optional(),
          to: z.string().datetime().optional(),
          limit: z.number().int().min(1).max(1000).optional(),
        })
        .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    let q = db
      .from("admin_audit_logs")
      .select("id, admin_user_id, action, target_type, target_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 200);
    if (data.action) q = q.eq("action", data.action);
    if (data.targetType) q = q.eq("target_type", data.targetType);
    if (data.adminUserId) q = q.eq("admin_user_id", data.adminUserId);
    if (data.from) q = q.gte("created_at", data.from);
    if (data.to) q = q.lte("created_at", data.to);
    if (data.search) {
      const term = `%${data.search.replace(/[%,]/g, "")}%`;
      q = q.or(`action.ilike.${term},target_id.ilike.${term},target_type.ilike.${term}`);
    }
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return (rows ?? []).map((row: Record<string, unknown>) => ({
      id: String(row["id"]),
      admin_user_id: (row["admin_user_id"] as string | null) ?? null,
      action: String(row["action"]),
      target_type: (row["target_type"] as string | null) ?? null,
      target_id: (row["target_id"] as string | null) ?? null,
      metadata: row["metadata"] ? JSON.stringify(row["metadata"]) : "",
      created_at: String(row["created_at"]),
    }));
  });

/** Distinct actions/target types, so the filters offer real values. */
export const adminAuditFacets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const { data: rows } = await db
      .from("admin_audit_logs")
      .select("action, target_type")
      .order("created_at", { ascending: false })
      .limit(1000);
    const list = (rows ?? []) as Array<{ action: string; target_type: string | null }>;
    return {
      actions: Array.from(new Set(list.map((r) => r.action))).sort(),
      targetTypes: Array.from(new Set(list.map((r) => r.target_type).filter(Boolean) as string[])).sort(),
    };
  });
