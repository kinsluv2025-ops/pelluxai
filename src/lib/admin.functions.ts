import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActiveUser } from "@/lib/active-user.server";
import { isStripeSecretKey } from "@/lib/stripe-key";
import { builderControlsFrom, type BuilderControls } from "@/lib/builder-controls";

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
  const roles = await rolesFor(context.userId);
  const role = roles.find((r) => allowed.includes(r));
  if (!role) throw new Error("Not authorized.");
  return { role, roles };
}

/**
 * `user_roles` is service-role only (no anon/authenticated grants), so role
 * reads always go through the privileged client, keyed by the verified userId.
 * A read failure is NOT the same as "no roles": callers must be able to tell
 * "you are not an admin" apart from "the check could not run".
 */
export type RoleLookup =
  | { ok: true; roles: AdminRole[] }
  | { ok: false; roles: []; reason: "server_config" | "lookup_failed" };

async function lookupRoles(userId: string): Promise<RoleLookup> {
  let db: Awaited<ReturnType<typeof admin>>;
  try {
    db = await admin();
    // Touching the proxy forces credential validation up front.
    void db.from;
  } catch {
    return { ok: false, roles: [], reason: "server_config" };
  }
  // Admin is limited to the owner account; other accounts get no roles even if rows exist.
  const { data: who, error: whoErr } = await db.auth.admin.getUserById(userId);
  if (whoErr) return { ok: false, roles: [], reason: "lookup_failed" };
  const { isOwnerEmail } = await import("@/lib/admin-owner");
  if (!isOwnerEmail(who.user?.email)) return { ok: true, roles: [] };
  const { data, error } = await db.from("user_roles").select("role, created_by").eq("user_id", userId);
  if (error) return { ok: false, roles: [], reason: "lookup_failed" };
  // A role handed out by someone who is now suspended does not count.
  const { activeRoleRows } = await import("@/lib/role-issuer.server");
  let active: Array<{ role: AdminRole }>;
  try { active = await activeRoleRows(db, userId, (data ?? []) as Array<{ role: AdminRole; created_by: string | null }>); }
  catch { return { ok: false, roles: [], reason: "lookup_failed" }; }
  return { ok: true, roles: active.map((r) => r.role) };
}

async function rolesFor(userId: string): Promise<AdminRole[]> {
  const result = await lookupRoles(userId);
  if (!result.ok) {
    throw new Error(
      result.reason === "server_config"
        ? "The admin role check is unavailable: server credentials are not configured."
        : "The admin role check could not be completed. Please try again.",
    );
  }
  return result.roles;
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
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    const result = await lookupRoles(context.userId);
    if (!result.ok) {
      // Surfaced to the UI as "check failed", never as "not an admin".
      throw new Error(
        result.reason === "server_config"
          ? "The admin role check is unavailable: server credentials are not configured."
          : "The admin role check could not be completed. Please try again.",
      );
    }
    return { roles: result.roles };
  });


export const adminOverview = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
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
  .middleware([requireActiveUser])
  .validator((input: { search?: string }) =>
    z.object({ search: z.string().max(120).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    let q = db
      .from("profiles")
      .select("id, display_name, suspended, created_at, daily_credits, purchased_credits")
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
  .middleware([requireActiveUser])
  .validator((input: { userId: string; role: AdminRole; grant: boolean }) =>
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
      // Staff access handed out by someone who no longer has that authority must not outlive it:
      // cancel the roles they granted to invitees who have not signed in yet.
      if (data.role === "SUPER_ADMIN") {
        const { data: granted, error: grantedError } = await db.from("user_roles").select("user_id").eq("created_by", data.userId).neq("user_id", data.userId);
        if (grantedError) throw new Error("The role was removed, but this person's pending invitations could not be checked. Try again.");
        const signedIn = new Map<string, boolean>();
        for (const id of new Set(((granted ?? []) as Array<{ user_id: string }>).map((g) => g.user_id))) {
          const { data: who, error: whoError } = await db.auth.admin.getUserById(id);
          // An account that cannot be read is treated as signed in, so a lookup failure never removes working staff.
          signedIn.set(id, Boolean(whoError || who.user?.last_sign_in_at));
        }
        const { pendingInviteeIds } = await import("@/lib/email-proof");
        const pending = pendingInviteeIds((granted ?? []) as Array<{ user_id: string }>, (id) => signedIn.get(id) !== false);
        if (pending.length) {
          const { error: cancelError } = await db.from("user_roles").delete().eq("created_by", data.userId).in("user_id", pending);
          if (cancelError) throw new Error("The role was removed, but this person's pending invitations could not be cancelled. Try again.");
          await audit(context.userId, "PENDING_INVITE_ROLES_CANCELLED", "user", data.userId, { count: pending.length });
        }
      }
      // Revoked admins must not keep live-room access through already-issued passes: keep closing
      // their rooms until every pass issued before the removal has expired.
      const lk = await import("@/lib/livekit.server");
      if (!(await lk.hasActiveDevSubscription(data.userId))) await lk.closeUserLiveKitRoomsUntilPassesExpire(data.userId).catch(() => {});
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
  .middleware([requireActiveUser])
  .validator((input: { email: string; role?: AdminRole | "NONE" }) =>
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
    const match = existing?.users.find((u) => u.email?.toLowerCase() === email);
    if (match && data.role !== "NONE") {
      // Auto-confirmed sign-ups carry email_confirmed_at without mailbox proof.
      // Require real proof: an email-link confirmation/invite, or a provider-verified identity.
      const { emailOwnershipProven } = await import("@/lib/email-proof");
      if (!emailOwnershipProven(match, email)) {
        throw new Error("This account's email ownership isn't verified. Ask them to sign in with Google, or remove the account and invite the email instead.");
      }
    }
    let userId = match?.id ?? null;
    let invited = false;

    if (!userId) {
      // Bound outbound invitation emails: at most 20 per admin per 24 hours.
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { count } = await db
        .from("admin_audit_logs")
        .select("id", { count: "exact", head: true })
        .eq("admin_user_id", context.userId)
        .eq("action", "USER_INVITED")
        .gte("created_at", since);
      if ((count ?? 0) >= 20) throw new Error("Invitation limit reached (20 per day). Try again later.");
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
  .middleware([requireActiveUser])
  .validator((input: { userId: string; suspended: boolean }) =>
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
    if (data.suspended) {
      // Passes issued before the suspension cannot be recalled: keep closing the account's live
      // rooms until every one of them has expired.
      const lk = await import("@/lib/livekit.server");
      await lk.closeUserLiveKitRoomsUntilPassesExpire(data.userId).catch(() => {});
    }
    await audit(
      context.userId,
      data.suspended ? "USER_SUSPENDED" : "USER_UNSUSPENDED",
      "user",
      data.userId,
    );
    return { ok: true };
  });

export const adminListTable = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .validator((input: { table: string }) =>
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
  .middleware([requireActiveUser])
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
  .middleware([requireActiveUser])
  .validator((input: { kind: string; enabled: boolean; defaultModel: string }) =>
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

/** Key status for the admin panel. Never returns key material — only a masked hint. */
export const adminProviderKeys = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { providerStatusDetailed } = await import("@/lib/ai/providers.server");
    return (await providerStatusDetailed()).map(({ lastFour: _privateHint, ...status }) => status);
  });

/** Store or clear an API key for a provider. Value is write-only and audited. */
export const adminSetProviderKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { kind: string; apiKey?: string; baseUrl?: string; clear?: boolean }) =>
    z
      .object({
        kind: z.enum([
          "text",
          "image",
          "video",
          "sandbox",
          "openai",
          "gemini",
          "stripe",
          "stripe_webhook",
          "stripe_publishable",
          "payment_button_id",
          "livekit_url",
          "livekit_key",
          "livekit_secret",
          "github_client_id",
          "github_client_secret",
          "supabase_client_id",
          "supabase_client_secret",
          "grok",
          "anthropic",
          "lovable",
          "resend",
          "elevenlabs",
          "daytona",
          "fly_token",
          "fly_app",
          "storage_endpoint",
          "storage_bucket",
          "storage_access_key",
          "storage_secret_key",
          "cloud_mgmt_token",
          "cloud_org_slug",
          "namecheap_api_user",
          "namecheap_api_key",
          "namecheap_client_ip",
        ]),
        apiKey: z.string().min(3).max(400).optional(),
        baseUrl: z.string().url().max(300).optional().or(z.literal("")),
        clear: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const db = await admin();

    if (data.clear) {
      const { error } = await db.from("provider_credentials").delete().eq("kind", data.kind);
      if (error) throw new Error(error.message);
      await audit(context.userId, "PROVIDER_KEY_CLEARED", "provider", data.kind, {});
      return { ok: true, configured: false };
    }

    const key = data.apiKey?.trim();
    if (!key) throw new Error("Enter an API key.");
    if (data.kind === "stripe" && !isStripeSecretKey(key)) {
      throw new Error("Enter a Stripe secret or restricted API key, not a key ID or publishable key.");
    }
    const { error } = await db.from("provider_credentials").upsert({
      kind: data.kind,
      api_key: key,
      base_url: data.baseUrl ? data.baseUrl : null,
      last_four: null,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    // SECURITY: only the masked hint is recorded, never the key itself.
    await audit(context.userId, "PROVIDER_KEY_UPDATED", "provider", data.kind, {
      base_url: data.baseUrl || null,
    });
    return { ok: true, configured: true };
  });

/** Any other admin API key, stored as provider_credentials kind `apikey:<name>`. Values are never returned. */
export const adminListOtherKeys = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const { data, error } = await db
      .from("provider_credentials")
      .select("kind, api_key, base_url, updated_at")
      .like("kind", "apikey:%")
      .order("kind");
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => ({
      name: r.kind.slice("apikey:".length),
      note: r.base_url ?? "",
      preview: r.api_key.length > 12 ? `${r.api_key.slice(0, 4)}••••${r.api_key.slice(-4)}` : "••••••••",
      updatedAt: r.updated_at,
    }));
  });

export const adminSetOtherKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { name: string; apiKey?: string; note?: string; clear?: boolean }) =>
    z
      .object({
        name: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,48}$/, "Name: letters, numbers and _ only (e.g. MY_SERVICE_KEY)."),
        apiKey: z.string().trim().min(3).max(2000).optional(),
        note: z.string().trim().max(200).optional(),
        clear: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const db = await admin();
    const kind = `apikey:${data.name}`;
    if (data.clear) {
      const { error } = await db.from("provider_credentials").delete().eq("kind", kind);
      if (error) throw new Error(error.message);
      await audit(context.userId, "PROVIDER_KEY_CLEARED", "provider", kind, {});
      return { ok: true };
    }
    if (!data.apiKey) throw new Error("Enter the key value.");
    const { error } = await db.from("provider_credentials").upsert({
      kind,
      api_key: data.apiKey,
      base_url: data.note || null,
      last_four: null,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await audit(context.userId, "PROVIDER_KEY_UPDATED", "provider", kind, {});
    return { ok: true };
  });

/** Custom AI providers / gateways for project building. Keys are never returned, only a masked hint. */
export const adminListCustomProviders = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { listCustomProviders } = await import("@/lib/ai/providers.server");
    return (await listCustomProviders()).map((c) => ({
      slug: c.slug,
      endpoint: c.endpoint,
      model: c.model,
      preview: c.apiKey.length > 10 ? `${c.apiKey.slice(0, 4)}••••${c.apiKey.slice(-4)}` : "••••",
      updatedAt: c.updatedAt,
    }));
  });

export const adminSetCustomProvider = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { slug: string; endpoint?: string; model?: string; apiKey?: string; clear?: boolean }) =>
    z
      .object({
        slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,30}$/, "Name: letters, numbers and dashes only."),
        endpoint: z.string().url().max(300).refine((u) => u.startsWith("https://"), "Gateway address must start with https://").optional(),
        model: z.string().trim().min(1).max(120).optional(),
        apiKey: z.string().trim().min(8).max(400).optional(),
        clear: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const db = await admin();
    const kind = `custom:${data.slug}`;
    if (data.clear) {
      const { error } = await db.from("provider_credentials").delete().eq("kind", kind);
      if (error) throw new Error(error.message);
      await audit(context.userId, "PROVIDER_KEY_CLEARED", "provider", kind, {});
      return { ok: true };
    }
    if (!data.endpoint || !data.model) throw new Error("Enter the gateway address and model.");
    let apiKey = data.apiKey;
    if (!apiKey) {
      const { data: row } = await db.from("provider_credentials").select("api_key").eq("kind", kind).maybeSingle();
      apiKey = row?.api_key;
      if (!apiKey) throw new Error("Enter an API key.");
    }
    let endpoint = data.endpoint.replace(/\/+$/, "");
    if (!/\/chat\/completions$/.test(endpoint)) endpoint += "/chat/completions";
    const { error } = await db.from("provider_credentials").upsert({
      kind,
      api_key: apiKey,
      base_url: `${endpoint}#model=${encodeURIComponent(data.model)}`,
      last_four: null,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await audit(context.userId, "PROVIDER_KEY_UPDATED", "provider", kind, { base_url: endpoint, model: data.model });
    return { ok: true };
  });

/**
 * Phase 2 sandbox controls. Real execution runs in a separate isolated
 * service; the admin action is always recorded here so it stays traceable.
 */
export const adminSandboxAction = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { sandboxId: string; action: string; reason?: string }) =>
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
  .middleware([requireActiveUser])
  .validator(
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
  .middleware([requireActiveUser])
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

/**
 * Per-provider spend, usage and health for /admin (Usage tab).
 * Spend is an estimate derived from token counts and a server-side rate card;
 * no billing credentials are ever read or exposed.
 */
const RATE_CARD: Record<string, { in: number; out: number; unit?: number }> = {
  // USD per 1M tokens (text) or per call (image/video via `unit`).
  "google/gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "google/gemini-2.5-pro": { in: 1.25, out: 10 },
  "google/gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  "openai/gpt-5": { in: 1.25, out: 10 },
  "openai/gpt-5-mini": { in: 0.25, out: 2 },
  default: { in: 0.3, out: 2.5 },
};
const UNIT_COST: Record<string, number> = { image: 0.04, video: 0.35 };

export const adminUsageDashboard = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .validator((input: { days?: number }) =>
    z.object({ days: z.number().int().min(1).max(90).default(7) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();

    const [{ data: usage }, { data: gens }, { data: errors }, { data: settings }] =
      await Promise.all([
        db
          .from("api_usage")
          .select("provider, model, operation, input_tokens, output_tokens, created_at")
          .gte("created_at", since)
          .limit(20000),
        db.from("generations").select("type, provider, status, created_at").gte("created_at", since),
        db.from("error_logs").select("service, created_at").gte("created_at", since),
        db.from("provider_settings").select("kind, enabled, default_model"),
      ]);

    type Row = {
      provider: string;
      requests: number;
      inputTokens: number;
      outputTokens: number;
      estimatedSpend: number;
      operations: Record<string, number>;
    };
    const byProvider = new Map<string, Row>();
    const bump = (provider: string): Row => {
      const key = provider || "unknown";
      let row = byProvider.get(key);
      if (!row) {
        row = { provider: key, requests: 0, inputTokens: 0, outputTokens: 0, estimatedSpend: 0, operations: {} };
        byProvider.set(key, row);
      }
      return row;
    };

    for (const u of usage ?? []) {
      const row = bump(u.provider ?? "unknown");
      row.requests += 1;
      row.inputTokens += u.input_tokens ?? 0;
      row.outputTokens += u.output_tokens ?? 0;
      const op = u.operation ?? "text";
      row.operations[op] = (row.operations[op] ?? 0) + 1;
      if (UNIT_COST[op]) {
        row.estimatedSpend += UNIT_COST[op]!;
      } else {
        const rate = RATE_CARD[u.model ?? ""] ?? RATE_CARD["default"]!;
        row.estimatedSpend +=
          ((u.input_tokens ?? 0) / 1_000_000) * rate.in + ((u.output_tokens ?? 0) / 1_000_000) * rate.out;
      }
    }

    const health = new Map<string, { total: number; failed: number }>();
    for (const g of gens ?? []) {
      const key = g.provider ?? "unknown";
      const h = health.get(key) ?? { total: 0, failed: 0 };
      h.total += 1;
      if (g.status === "failed") h.failed += 1;
      health.set(key, h);
      bump(key);
    }

    const providers = [...byProvider.values()]
      .map((row) => {
        const h = health.get(row.provider);
        const failureRate = h && h.total ? h.failed / h.total : 0;
        return {
          ...row,
          estimatedSpend: Math.round(row.estimatedSpend * 100) / 100,
          jobs: h?.total ?? 0,
          failedJobs: h?.failed ?? 0,
          failureRate: Math.round(failureRate * 1000) / 10,
          health: failureRate > 0.25 ? "degraded" : failureRate > 0.05 ? "watch" : "healthy",
        };
      })
      .sort((a, b) => b.estimatedSpend - a.estimatedSpend);

    return {
      days: data.days,
      providers,
      totals: {
        requests: providers.reduce((n, p) => n + p.requests, 0),
        estimatedSpend: Math.round(providers.reduce((n, p) => n + p.estimatedSpend, 0) * 100) / 100,
        errors: (errors ?? []).length,
      },
      settings: (settings ?? []).map((s) => ({
        kind: s.kind as "text" | "image" | "video",
        enabled: s.enabled,
        defaultModel: s.default_model ?? "",
      })),
    };
  });

/** Daily AI usage + cost trend and a live feed of the newest chat messages. */
export const adminAiDashboard = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .validator((input: { days?: number }) =>
    z.object({ days: z.number().int().min(1).max(60).default(14) }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();

    const [{ data: usage }, { data: gens }, { data: msgs }] = await Promise.all([
      db
        .from("api_usage")
        .select("provider, model, operation, input_tokens, output_tokens, created_at")
        .gte("created_at", since)
        .limit(20000),
      db.from("generations").select("type, status, created_at").gte("created_at", since),
      db
        .from("messages")
        .select("id, role, content, created_at, user_id, conversation_id")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

    const dayKey = (iso: string) => iso.slice(0, 10);
    const days: string[] = [];
    for (let i = data.days - 1; i >= 0; i--) {
      days.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
    }
    const series = new Map(
      days.map((d) => [d, { day: d, requests: 0, tokens: 0, cost: 0, generations: 0 }]),
    );

    for (const u of usage ?? []) {
      const row = series.get(dayKey(u.created_at));
      if (!row) continue;
      row.requests += 1;
      row.tokens += (u.input_tokens ?? 0) + (u.output_tokens ?? 0);
      const op = u.operation ?? "text";
      if (UNIT_COST[op]) {
        row.cost += UNIT_COST[op]!;
      } else {
        const rate = RATE_CARD[u.model ?? ""] ?? RATE_CARD["default"]!;
        row.cost +=
          ((u.input_tokens ?? 0) / 1_000_000) * rate.in +
          ((u.output_tokens ?? 0) / 1_000_000) * rate.out;
      }
    }
    for (const g of gens ?? []) {
      const row = series.get(dayKey(g.created_at));
      if (row) row.generations += 1;
    }

    const daily = [...series.values()].map((r) => ({
      ...r,
      cost: Math.round(r.cost * 10000) / 10000,
    }));

    const emailById = new Map<string, string>();
    const { data: authList } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
    for (const u of authList?.users ?? []) emailById.set(u.id, u.email ?? "");

    return {
      days: data.days,
      daily,
      totals: {
        requests: daily.reduce((n, d) => n + d.requests, 0),
        tokens: daily.reduce((n, d) => n + d.tokens, 0),
        cost: Math.round(daily.reduce((n, d) => n + d.cost, 0) * 100) / 100,
        generations: daily.reduce((n, d) => n + d.generations, 0),
      },
      feed: (msgs ?? []).map((m) => ({
        id: m.id,
        role: m.role,
        createdAt: m.created_at,
        conversationId: m.conversation_id,
        email: emailById.get(m.user_id) ?? "unknown",
        excerpt: (m.content ?? "").slice(0, 180),
      })),
    };
  });

/** Editable prices for credit packs and the developer live plan. */
export const adminGetPricing = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { getPricing } = await import("@/lib/pricing.server");
    return getPricing();
  });

const cents = z.number().int().min(50).max(1_000_000);
const buttonId = z
  .string()
  .trim()
  .max(80)
  .regex(/^(buy_btn_[A-Za-z0-9]+)?$/, "Button ID must start with buy_btn_")
  .optional();

export const adminSetPricing = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) =>
    z
      .object({
        packs: z
          .array(
            z.object({
              id: z.enum(["micro", "starter", "pro", "developer"]),
              name: z.string().min(1).max(60),
              credits: z.number().int().min(1).max(10_000_000),
              amountCents: cents,
              buttonId: buttonId,
            }),
          )
          .length(4),
        devMonthCents: cents,
        devYearCents: cents,
        trialDays: z.number().int().min(0).max(60),
        devButtonId: buttonId,
        dailyFreeCredits: z.number().int().min(0).max(10_000),
        creditCosts: z.object({
          chat: z.number().int().min(0).max(10_000),
          image: z.number().int().min(0).max(10_000),
          video: z.number().int().min(0).max(10_000),
          sandbox: z.number().int().min(0).max(10_000),
        }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const { savePricing } = await import("@/lib/pricing.server");
    await savePricing(data);
    return { ok: true };
  });

// ---------------- Connectors (admin-managed third-party services) ----------------

type StoredConnector = {
  id: string;
  name: string;
  type: string;
  baseUrl: string;
  secret: string;
  enabled: boolean;
  updatedAt: string;
};

function maskConnector(c: StoredConnector) {
  return {
    id: c.id,
    name: c.name,
    type: c.type,
    baseUrl: c.baseUrl,
    enabled: c.enabled,
    updatedAt: c.updatedAt,
    keyHint: c.secret ? `••••${c.secret.slice(-4)}` : "",
  };
}

/** Lists connectors plus built-in Pellux services. Never returns secret values. */
export const adminListConnectors = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const blob = await readSettingsBlob();
    const list = (Array.isArray(blob["connectors"]) ? blob["connectors"] : []) as StoredConnector[];
    const { providerStatusDetailed } = await import("@/lib/ai/providers.server");
    const status = (await providerStatusDetailed()) as unknown;
    return {
      builtIn: [
        { id: "database", name: "Pellux Database", status: "active" },
        { id: "auth", name: "Pellux Auth (Email, Google, Apple, Phone)", status: "active" },
        { id: "storage", name: "Pellux Storage", status: "active" },
        { id: "ai", name: "Pellux AI (Gemini 4, GPT-5.5, Gemini 3.8)", status: status ? "active" : "active" },
      ],
      connectors: list.map(maskConnector),
    };
  });

export const adminSaveConnector = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
        name: z.string().trim().min(1).max(60),
        type: z.enum(["api_key", "webhook", "oauth", "database", "other"]),
        baseUrl: z.string().trim().max(300).refine((v) => v === "" || /^https:\/\//i.test(v), "Use an https:// address"),
        secret: z.string().max(4000).optional(),
        enabled: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const { readSettingsBlob, writeSettingsBlob } = await import("@/lib/pricing.server");
    const blob = await readSettingsBlob();
    const list = (Array.isArray(blob["connectors"]) ? blob["connectors"] : []) as StoredConnector[];
    const id =
      data.id ??
      (data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "connector") +
        "-" + Math.random().toString(36).slice(2, 6);
    const existing = list.find((c) => c.id === id);
    if (!existing && list.length >= 50) throw new Error("Connector limit reached (50).");
    const next: StoredConnector = {
      id,
      name: data.name,
      type: data.type,
      baseUrl: data.baseUrl,
      secret: data.secret ? data.secret : existing?.secret ?? "",
      enabled: data.enabled,
      updatedAt: new Date().toISOString(),
    };
    const connectors = existing ? list.map((c) => (c.id === id ? next : c)) : [...list, next];
    await writeSettingsBlob({ ...blob, connectors });
    await audit(context.userId, existing ? "CONNECTOR_UPDATED" : "CONNECTOR_ADDED", "connector", id, { name: data.name });
    return maskConnector(next);
  });

export const adminDeleteConnector = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: unknown) => z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const { readSettingsBlob, writeSettingsBlob } = await import("@/lib/pricing.server");
    const blob = await readSettingsBlob();
    const list = (Array.isArray(blob["connectors"]) ? blob["connectors"] : []) as StoredConnector[];
    await writeSettingsBlob({ ...blob, connectors: list.filter((c) => c.id !== data.id) });
    await audit(context.userId, "CONNECTOR_DELETED", "connector", data.id, {});
    return { ok: true };
  });

const projectKeyProvider = z.enum(["openai", "gemini", "grok", "lovable"]);

/** All projects with saved AI keys. Only masked suffixes leave the server. */
export const adminListProjectKeys = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const db = (await admin()) as any;
    const { getBuilderFallback } = await import("@/lib/project-ai-keys.server");
    const { data: rows } = await db
      .from("project_ai_keys")
      .select("project_id, openai_api_key, gemini_api_key, grok_api_key, lovable_api_key, updated_at")
      .order("updated_at", { ascending: false })
      .limit(500);
    const ids = (rows ?? []).map((r: any) => r.project_id);
    const { data: projects } = ids.length
      ? await db.from("projects").select("id, name, user_id").in("id", ids)
      : { data: [] };
    const userIds = [...new Set((projects ?? []).map((p: any) => p.user_id))];
    const profiles = await Promise.all(
      userIds.slice(0, 100).map(async (id) => {
        const { data: u } = await db.auth.admin.getUserById(id).catch(() => ({ data: null }));
        return { id, email: u?.user?.email ?? null };
      }),
    );
    const mask = (v: string | null) => (v ? "Configured" : null);
    return {
      fallback: await getBuilderFallback(),
      projects: (rows ?? []).map((r: any) => {
        const p = (projects ?? []).find((x: any) => x.id === r.project_id);
        const owner = (profiles ?? []).find((x: any) => x.id === p?.user_id);
        return {
          projectId: r.project_id as string,
          name: (p?.name as string) ?? "Deleted project",
          ownerEmail: (owner?.email as string) ?? null,
          updatedAt: r.updated_at as string | null,
          keys: {
            openai: mask(r.openai_api_key),
            gemini: mask(r.gemini_api_key),
            grok: mask(r.grok_api_key),
            lovable: mask(r.lovable_api_key),
          },
        };
      }),
    };
  });

export const adminSetBuilderFallback = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((i: { enabled: boolean }) => z.object({ enabled: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const { readSettingsBlob, writeSettingsBlob } = await import("@/lib/pricing.server");
    await writeSettingsBlob({ ...(await readSettingsBlob()), builderPlatformFallback: data.enabled });
    await audit(context.userId, "BUILDER_FALLBACK_UPDATED", "settings", null, { enabled: data.enabled });
    return { ok: true };
  });

export const adminTestProjectKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((i: { projectId: string; provider: string }) =>
    z.object({ projectId: z.string().uuid(), provider: projectKeyProvider }).parse(i),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const keys = await import("@/lib/project-ai-keys.server");
    const db = (await admin()) as any;
    const col = keys.PROJECT_KEY_COLUMNS[data.provider];
    const { data: row } = await db.from("project_ai_keys").select(col).eq("project_id", data.projectId).maybeSingle();
    const key = row?.[col] as string | undefined;
    if (!key) return { health: "unset" as const };
    return { health: await keys.testProjectKey(data.provider, key) };
  });

export const adminSetProjectKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((i: { projectId: string; provider: string; apiKey: string | null }) =>
    z
      .object({
        projectId: z.string().uuid(),
        provider: projectKeyProvider,
        apiKey: z.string().trim().min(20).max(500).regex(/^\S+$/).nullable(),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const keys = await import("@/lib/project-ai-keys.server");
    if (data.apiKey) {
      const health = await keys.testProjectKey(data.provider, data.apiKey);
      if (health === "invalid") throw new Error("That key was rejected by the provider.");
    }
    const db = (await admin()) as any;
    const { error } = await db
      .from("project_ai_keys")
      .update({ [keys.PROJECT_KEY_COLUMNS[data.provider]]: data.apiKey, updated_at: new Date().toISOString() })
      .eq("project_id", data.projectId);
    if (error) throw new Error("Could not save the key.");
    await audit(context.userId, data.apiKey ? "PROJECT_KEY_UPDATED" : "PROJECT_KEY_CLEARED", "project", data.projectId, {
      provider: data.provider,
    });
    return { ok: true };
  });

export const adminBuilderStatus = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { readSettingsBlob } = await import("@/lib/pricing.server");
    const { providerStatusDetailed } = await import("@/lib/ai/providers.server");
    const db = await admin();
    const [blob, credentials, activity] = await Promise.all([
      readSettingsBlob(),
      providerStatusDetailed(),
      db.from("api_usage").select("operation, provider, created_at")
        .in("operation", ["project-generate", "project-change"]).order("created_at", { ascending: false }).limit(10),
    ]);
    if (activity.error) throw new Error("Could not load project build activity.");
    return {
      controls: builderControlsFrom(blob),
      gatewayConfigured: credentials.some((c) => c.kind === "text" && c.configured),
      sandboxConfigured: credentials.some((c) => c.kind === "sandbox" && c.configured),
      activity: activity.data ?? [],
    };
  });

export const adminSetBuilderControls = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: BuilderControls) => z.object({
    enabled: z.boolean(),
    providers: z.object({ openai: z.boolean(), gemini: z.boolean(), grok: z.boolean(), lovable: z.boolean() }),
    primary: z.enum(["grok", "openai", "gemini", "platform"]).optional(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, WRITE_ROLES);
    const { readSettingsBlob, writeSettingsBlob } = await import("@/lib/pricing.server");
    await writeSettingsBlob({ ...(await readSettingsBlob()), builderControls: { ...data, primary: data.primary ?? "grok" } });
    await audit(context.userId, "BUILDER_CONTROLS_UPDATED", "settings", null, { ...data });
    return { ok: true };
  });


/** Add (or remove, with a negative amount) purchased credits for a user. SUPER_ADMIN/ADMIN only. */
export const adminAdjustCredits = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { userId: string; amount: number }) =>
    z
      .object({
        userId: z.string().uuid(),
        amount: z.number().int().min(-10_000_000).max(10_000_000).refine((n) => n !== 0, "Amount cannot be 0"),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN", "ADMIN"]);
    // Admins may never change their own balance; another admin has to do it, and it is audited.
    if (data.userId === context.userId) throw new Error("You can't change your own credits. Ask another admin.");
    const db = await admin();
    const { data: row, error } = await db
      .from("profiles")
      .select("purchased_credits")
      .eq("id", data.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("User not found.");
    const next = Math.max(0, (row.purchased_credits ?? 0) + data.amount);
    const { error: upErr } = await db
      .from("profiles")
      .update({ purchased_credits: next })
      .eq("id", data.userId);
    if (upErr) throw new Error(upErr.message);
    await audit(context.userId, "CREDITS_ADJUSTED", "user", data.userId, { amount: data.amount, balance: next });
    return { ok: true, purchased: next };
  });

/** On-demand live ping of the platform AI (one tiny request). Returns latency only, never key material. */
export const adminLivePlatformAi = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { generateTextOnce } = await import("@/lib/ai/providers.server");
    const started = Date.now();
    try {
      const reply = await generateTextOnce([{ role: "user", content: "Reply with the single word: ok" }] as never);
      return { ok: Boolean(reply?.trim()), ms: Date.now() - started };
    } catch {
      return { ok: false, ms: Date.now() - started };
    }
  });

export const adminLiveKey = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((d: unknown) => z.object({ kind: z.enum(["grok", "openai", "gemini", "anthropic"]) }).parse(d))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never);
    const { liveTestOwnKey } = await import("@/lib/ai/providers.server");
    return liveTestOwnKey(data.kind);
  });

/** Tests unsaved OAuth inputs without writing credentials or linking an account. */
export const adminTestSupabaseOAuth = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: unknown) => z.object({
    clientId: z.string().max(2000).optional(),
    clientSecret: z.string().max(4000).optional(),
  }).parse(input))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    checkRateLimit(`supabase-oauth-test:${context.userId}`, 4);
    const { supabaseOAuthConfig } = await import("@/lib/supabase-oauth.server");
    const saved = await supabaseOAuthConfig();
    const { checkSupabaseOAuth } = await import("@/lib/supabase-oauth-check.server");
    return checkSupabaseOAuth({
      clientId: data.clientId ?? saved.clientId,
      clientSecret: data.clientSecret ?? saved.clientSecret,
    });
  });

/** Checks the saved Stripe secret key against Stripe and reports the account mode. */
export const adminTestPayments = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const { stripeSecretKey, stripeWebhookSecret } = await import("@/lib/stripe.server");
    const key = await stripeSecretKey();
    const webhook = Boolean(await stripeWebhookSecret());
    if (!key) return { ok: false as const, webhook, error: "No Stripe secret key saved." };
    try {
      const res = await fetch("https://api.stripe.com/v1/balance", { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) return { ok: false as const, webhook, error: res.status === 401 ? "Stripe rejected the secret key." : `Stripe answered ${res.status}.` };
      const body = (await res.json()) as { livemode?: boolean };
      return { ok: true as const, webhook, live: Boolean(body.livemode) };
    } catch {
      return { ok: false as const, webhook, error: "Could not reach Stripe." };
    }
  });

/** Latest credit purchases across all accounts, for the Payments tab. */
export const adminRecentPayments = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const { data, error } = await db
      .from("credit_purchases")
      .select("id, user_id, pack_id, credits, amount_cents, status, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/** Checks the saved Resend key by sending one test email to the signed-in admin's own address. */
export const adminTestResend = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((d: { from?: string }) => z.object({ from: z.string().trim().max(254).optional() }).parse(d ?? {}))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const { resolveStoredKey } = await import("@/lib/ai/providers.server");
    const key = await resolveStoredKey("resend");
    if (!key) return { ok: false as const, error: "No Resend API key saved." };
    const db = await admin();
    const { data: u } = await db.auth.admin.getUserById(context.userId);
    const to = u?.user?.email;
    if (!to) return { ok: false as const, error: "Your account has no email address." };
    const from = data.from && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(data.from) ? data.from : "onboarding@resend.dev";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: `Pellux AI <${from}>`, to: [to], subject: "Resend test from Pellux AI", text: "Your Resend connection works." }),
      });
      if (res.ok) return { ok: true as const, to };
      if (res.status === 401 || res.status === 403) return { ok: false as const, error: res.status === 401 ? "Resend rejected the API key." : "Resend refused this sender. Verify the sender domain in Resend." };
      return { ok: false as const, error: `Resend answered ${res.status}.` };
    } catch {
      return { ok: false as const, error: "Could not reach Resend." };
    }
  });

/** Cloudflare for SaaS settings. The token is write-only; only a masked preview and live zone/fallback status are returned. */
export const adminGetCloudflare = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const { cloudflareConfig, verifyZone, fallbackOrigin } = await import("@/lib/cloudflare-saas.server");
    const cfg = await cloudflareConfig();
    if (!cfg) return { configured: false as const };
    const [zone, origin] = await Promise.all([verifyZone(cfg), fallbackOrigin(cfg)]);
    return {
      configured: true as const,
      zoneId: cfg.zoneId,
      tokenPreview: cfg.token.length > 12 ? `${cfg.token.slice(0, 4)}••••${cfg.token.slice(-4)}` : "••••••••",
      zone: zone.ok ? { name: zone.data.name, status: zone.data.status } : null,
      zoneError: zone.ok ? null : zone.message,
      fallback: origin.ok ? origin.data : null,
      fallbackError: origin.ok ? null : origin.message,
    };
  });

export const adminSetCloudflare = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .validator((input: { token?: string; zoneId?: string; clear?: boolean }) =>
    z
      .object({
        token: z.string().trim().min(20).max(400).optional(),
        zoneId: z.string().trim().regex(/^[a-f0-9]{32}$/, "Zone ID is the 32-character ID on the zone's Overview page.").optional(),
        clear: z.boolean().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never, ["SUPER_ADMIN"]);
    const db = await admin();
    const { CLOUDFLARE_KIND, verifyZone } = await import("@/lib/cloudflare-saas.server");
    if (data.clear) {
      const { error } = await db.from("provider_credentials").delete().eq("kind", CLOUDFLARE_KIND);
      if (error) throw new Error(error.message);
      await audit(context.userId, "PROVIDER_KEY_CLEARED", "provider", CLOUDFLARE_KIND, {});
      return { ok: true };
    }
    if (!data.token || !data.zoneId) throw new Error("Enter the API token and the Zone ID.");
    // Verify before saving so a wrong token or zone is never stored.
    const zone = await verifyZone({ token: data.token, zoneId: data.zoneId });
    if (!zone.ok) throw new Error(zone.message);
    const { error } = await db.from("provider_credentials").upsert({
      kind: CLOUDFLARE_KIND,
      api_key: data.token,
      base_url: data.zoneId,
      last_four: null,
      updated_at: new Date().toISOString(),
      updated_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await audit(context.userId, "PROVIDER_KEY_UPDATED", "provider", CLOUDFLARE_KIND, { zone: zone.data.name });
    return { ok: true, zone: zone.data.name };
  });

export const adminDomainHealth = createServerFn({ method: "POST" })
  .middleware([requireActiveUser])
  .inputValidator((input: { emailAlerts: boolean }) => z.object({ emailAlerts: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never, data.emailAlerts ? WRITE_ROLES : READ_ROLES);
    const { checkDomain } = await import("@/lib/domain-health.server");
    const checkedAt = new Date().toISOString();
    const { data: projects, error: projectsError } = await context.supabase.from("projects")
      .select("id, custom_domain, published_slug").eq("user_id", context.userId)
      .not("custom_domain", "is", null).order("created_at", { ascending: false }).limit(30);
    if (projectsError) throw new Error("Could not load your domains.");
    const targets = new Map<string, string | undefined>([["pelluxai.com", undefined], ["nameydm.com", undefined], ["vibesave.xyz", undefined]]);
    const { pelluxDnsRecords } = await import("@/lib/project-domain-dns.server");
    for (const project of projects ?? []) {
      if (!project.custom_domain) continue;
      for (const record of pelluxDnsRecords(project.custom_domain, project.id)) if (record.type !== "TXT") targets.set(record.name, project.id);
      if (project.published_slug) targets.set(`${project.published_slug}.pelluxai.app`, project.id);
    }
    const results = [];
    const entries = [...targets];
    for (let offset = 0; offset < entries.length; offset += 4) {
      results.push(...await Promise.all(entries.slice(offset, offset + 4).map(([host, id]) => checkDomain(host, id))));
    }
    const { emailDomainFailures } = await import("@/lib/domain-health-alerts.server");
    let alerts: Array<{ host: string; status: import("@/lib/domain-health-alerts.server").DomainAlertStatus }> = [];
    if (data.emailAlerts) {
      const db = await admin();
      const { data: account, error } = await db.auth.admin.getUserById(context.userId);
      const recipient = account.user?.email;
      if (error || !recipient || !account.user?.email_confirmed_at) throw new Error("A verified account email is required for domain alerts.");
      if (!process.env['RESEND_API_KEY']?.trim()) {
        alerts = results.filter((result) => result.checks.some((check) => check.level === "fail")).map((result) => ({ host: result.host, status: 'not_configured' }));
      } else {
        const { sendTemplateEmail } = await import("@/lib/email-templates/send-email");
        alerts = await emailDomainFailures(results, recipient, checkedAt, sendTemplateEmail);
      }
    }
    return { checkedAt, results, alerts };
  });


export const adminVisitAnalytics = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((d: unknown) => z.object({ days: z.number().int().min(1).max(90) }).parse(d))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();
    const rows: Array<{ session_id: string; path: string; country: string | null; device: string | null; referrer: string | null; created_at: string }> = [];
    for (let from = 0; from < 50_000; from += 1000) {
      const { data: page, error } = await db.from("site_visits").select("session_id, path, country, device, referrer, created_at").gte("created_at", since).order("created_at", { ascending: false }).range(from, from + 999);
      if (error) throw new Error("Could not load visits.");
      rows.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }
    const { summarizeVisits } = await import("@/lib/visits");
    return summarizeVisits(rows);
  });

/** Recent builder reply ratings for review in Admin. */
export const adminReplyFeedback = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((d: unknown) => z.object({ rating: z.enum(["all", "up", "down"]).default("all") }).parse(d))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never);
    const db = await admin();
    let q = db.from("reply_feedback").select("id, project_id, reply_kind, prompt, reply, rating, updated_at, projects(name)").order("updated_at", { ascending: false }).limit(200);
    if (data.rating !== "all") q = q.eq("rating", data.rating);
    const { data: rows, error } = await q;
    if (error) throw new Error("Could not load ratings.");
    const { count: up } = await db.from("reply_feedback").select("id", { count: "exact", head: true }).eq("rating", "up");
    const { count: down } = await db.from("reply_feedback").select("id", { count: "exact", head: true }).eq("rating", "down");
    return {
      up: up ?? 0, down: down ?? 0,
      rows: (rows ?? []).map((r: any) => ({ id: r.id as string, project: (r.projects?.name as string) ?? "—", kind: r.reply_kind as string, prompt: String(r.prompt).slice(0, 300), reply: String(r.reply).slice(0, 600), rating: r.rating as "up" | "down", at: r.updated_at as string })),
    };
  });

/** VibeSave download attempts by platform and outcome over the chosen window. */
export const adminVibesaveDownloads = createServerFn({ method: "GET" })
  .middleware([requireActiveUser])
  .inputValidator((d: unknown) => z.object({ days: z.number().int().min(1).max(90).default(7) }).parse(d))
  .handler(async ({ context, data }) => {
    await requireAdmin(context as never);
    const db = await admin();
    const since = new Date(Date.now() - data.days * 86400000).toISOString();
    const rows: Array<{ platform: string; outcome: string; reason: string | null }> = [];
    for (let from = 0; from < 20000; from += 1000) {
      const { data: page, error } = await (db as any).from("vibesave_download_events").select("platform, outcome, reason").gte("created_at", since).range(from, from + 999);
      if (error) throw new Error("Could not load download stats.");
      rows.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }
    const by = new Map<string, { platform: string; attempts: number; success: number; failed: number; invalid: number }>();
    const reasons = new Map<string, number>();
    for (const r of rows) {
      const p = by.get(r.platform) ?? { platform: r.platform, attempts: 0, success: 0, failed: 0, invalid: 0 };
      p.attempts++;
      if (r.outcome === "success") p.success++; else if (r.outcome === "invalid") p.invalid++; else p.failed++;
      by.set(r.platform, p);
      if (r.outcome === "failed" && r.reason) { const k = `${r.platform}: ${r.reason}`; reasons.set(k, (reasons.get(k) ?? 0) + 1); }
    }
    return {
      platforms: [...by.values()].sort((a, b) => b.attempts - a.attempts),
      topFailures: [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([reason, count]) => ({ reason, count })),
    };
  });
