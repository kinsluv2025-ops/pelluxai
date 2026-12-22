import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, PageHeader } from "@/components/app-shell";
import {
  adminAiDashboard,
  adminAuditFacets,
  adminInviteUser,
  adminListAuditLogs,
  adminListTable,
  adminListUsers,
  adminOverview,
  adminProviders,
  adminProviderKeys,
  adminSetProviderKey,
  adminSetSuspended,
  adminAdjustCredits,
  adminSetUserRole,
  adminUpdateProvider,
  adminUsageDashboard,
  adminTestPayments,
  adminTestSupabaseOAuth,
  adminTestResend,
  adminRecentPayments,
  adminVisitAnalytics,
  adminReplyFeedback,
  adminVibesaveDownloads,
  type AdminRole,
} from "@/lib/admin.functions";
import { IMAGE_MODELS, TEXT_MODELS, VIDEO_MODELS } from "@/lib/ai/types";
import { SITE_URL } from "@/lib/site";
import { AdminPricingPanel } from "@/components/admin-pricing-panel";
import { AdminConnectorsPanel } from "@/components/admin-connectors-panel";
import { AdminProjectKeysPanel } from "@/components/admin-project-keys-panel";
import { AdminOtherKeysPanel } from "@/components/admin-other-keys-panel";
import { AdminCloudflarePanel } from "@/components/admin-cloudflare-panel";
import { AdminProjectTags } from "@/components/admin-project-tags";

const ROLES: AdminRole[] = ["SUPER_ADMIN", "ADMIN", "SUPPORT", "MODERATOR", "ANALYST"];
type RoleOption = AdminRole | "NONE";


/** Audit views are shareable: every filter lives in the URL. */
type AdminSearch = {
  tab?: string | undefined;
  search?: string | undefined;
  action?: string | undefined;
  targetType?: string | undefined;
  adminUserId?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  limit?: number | undefined;
};

function str(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

export const Route = createFileRoute("/_authenticated/admin")({
  validateSearch: (search: Record<string, unknown>): AdminSearch => ({
    tab: str(search["tab"]),
    search: str(search["search"]),
    action: str(search["action"]),
    targetType: str(search["targetType"]),
    adminUserId: str(search["adminUserId"]),
    from: str(search["from"]),
    to: str(search["to"]),
    limit: Number(search["limit"]) > 0 ? Number(search["limit"]) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Admin — Pellux AI" },
      { name: "description", content: "Operational dashboard for Pellux AI administrators." },
      { property: "og:title", content: "Admin — Pellux AI" },
      { property: "og:description", content: "Manage Pellux AI services, project agents and provider keys." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const TABLES = [
  { id: "conversations", label: "Conversations" },
  { id: "projects", label: "Projects" },
  { id: "generations", label: "Generations" },
  { id: "error_logs", label: "Errors" },
  { id: "admin_audit_logs", label: "Audit logs" },
] as const;

function AdminPage() {
  const queryClient = useQueryClient();
  // A shared audit-log link opens straight on the audit tab.
  const urlTab = Route.useSearch().tab;
  const [tab, setTab] = useState<
    "dashboard" | "analytics" | "ratings" | "downloads" | "hilltopads" | "users" | "plans" | "payments" | "providers" | "project-keys" | "connectors" | "usage" | (typeof TABLES)[number]["id"]
  >(
    (urlTab as "dashboard") ?? "dashboard",
  );
  const [search, setSearch] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<RoleOption>("SUPPORT");


  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: () => adminOverview() });

  const users = useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () => adminListUsers({ data: search ? { search } : {} }),
    enabled: tab === "users",
  });

  const providers = useQuery({
    queryKey: ["admin", "providers"],
    queryFn: () => adminProviders(),
    enabled: tab === "providers" || tab === "connectors",
  });

  const isTable = TABLES.some((t) => t.id === tab);
  const rows = useQuery({
    queryKey: ["admin", "table", tab],
    queryFn: () => adminListTable({ data: { table: tab as (typeof TABLES)[number]["id"] } }),
    enabled: isTable && tab !== "admin_audit_logs",
  });

  const updateProvider = useMutation({
    mutationFn: (input: { kind: "text" | "image" | "video"; enabled: boolean; defaultModel: string }) =>
      adminUpdateProvider({ data: input }),
    onSuccess: async () => {
      toast.success("Provider settings saved");
      await queryClient.invalidateQueries({ queryKey: ["admin", "providers"] });
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });

  const suspend = useMutation({
    mutationFn: (input: { userId: string; suspended: boolean }) => adminSetSuspended({ data: input }),
    onSuccess: async () => {
      toast.success("User updated");
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });

  const setRole = useMutation({
    mutationFn: (input: { userId: string; role: AdminRole; grant: boolean }) =>
      adminSetUserRole({ data: input }),
    onSuccess: async () => {
      toast.success("Role updated");
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });

  const adjustCredits = useMutation({
    mutationFn: (input: { userId: string; amount: number }) => adminAdjustCredits({ data: input }),
    onSuccess: async (r) => {
      toast.success(`Credits updated. New balance: ${r.purchased}`);
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update credits."),
  });

  const invite = useMutation({
    mutationFn: (input: { email: string; role: RoleOption }) => adminInviteUser({ data: input }),
    onSuccess: async (result) => {
      toast.success(result.invited ? "Invite sent" : "Existing user updated");
      setInviteEmail("");
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not invite."),
  });


  if (overview.isError) {
    // Say exactly why access was refused instead of a blanket denial.
    const reason =
      overview.error instanceof Error ? overview.error.message : "Unknown error.";
    const denied = /not authorized/i.test(reason);
    return (
      <div className="mx-auto max-w-2xl p-6">
        <ErrorState
          message={
            denied
              ? "Your account does not have an admin role. Ask a super admin to grant you one."
              : reason
          }
        />
        {!denied && (
          <Button className="mt-4" onClick={() => void overview.refetch()}>
            Try again
          </Button>
        )}
      </div>
    );
  }


  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title="Admin"
        description={overview.data ? `Signed in as ${overview.data.role}` : "Operational overview"}
      />

      <nav aria-label="Admin sections" className="sticky top-0 z-20 -mx-6 mb-6 flex gap-2 overflow-x-auto border-b border-border bg-background/95 px-6 py-2 backdrop-blur">
        {(
          [
            { id: "dashboard", label: "Dashboard" },
            { id: "analytics", label: "Visitors" },
            { id: "ratings", label: "Reply ratings" },
            { id: "downloads", label: "VibeSave downloads" },
            { id: "hilltopads", label: "Ads (AdSense, HilltopAds…)" },
            { id: "users", label: "Users" },
            { id: "plans", label: "Plans & Pricing" },
            { id: "payments", label: "Payments" },
            { id: "usage", label: "Usage" },
            ...TABLES,
            { id: "providers", label: "Providers & Connectors" },
            { id: "project-keys", label: "Project AI Agent" },
          ] as Array<{ id: typeof tab; label: string }>
        ).map((t) => (
          <Button key={t.id} size="sm" className="shrink-0" variant={tab === t.id ? "default" : "outline"} onClick={() => { setTab(t.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {t.label}
          </Button>
        ))}
      </nav>

      {tab === "dashboard" && overview.data && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Users" value={overview.data.users} />
            <Metric label="New (24h)" value={overview.data.newUsers} />
            <Metric label="Conversations" value={overview.data.conversations} />
            <Metric label="Messages" value={overview.data.messages} />
            <Metric label="Projects" value={overview.data.projects} />
            <Metric label="Images" value={overview.data.images} />
            <Metric label="Videos" value={overview.data.videos} />
            <Metric label="AI requests" value={overview.data.aiRequests} />
            <Metric label="Errors (24h)" value={overview.data.recentErrors} />
          </div>
          <AiDashboardPanel />
        </div>
      )}


      {tab === "users" && (
        <div className="space-y-4">
          <form
            className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!inviteEmail.trim()) return;
              invite.mutate({ email: inviteEmail.trim(), role: inviteRole });
            }}
          >
            <div className="min-w-[220px] flex-1">
              <label className="text-xs text-muted-foreground" htmlFor="invite-email">
                Invite a staff member (they set their own password)
              </label>
              <Input
                id="invite-email"
                type="email"
                placeholder="teammate@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <select
              aria-label="Role for invited user"
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as RoleOption)}
            >
              {(["NONE", ...ROLES] as RoleOption[]).map((r) => (
                <option key={r} value={r}>
                  {r === "NONE" ? "No admin role" : r}
                </option>
              ))}
            </select>
            <Button type="submit" size="sm" disabled={invite.isPending}>
              {invite.isPending ? "Sending…" : "Send invite"}
            </Button>
          </form>

          <Input
            className="max-w-xs"
            placeholder="Search by display name"
            aria-label="Search users"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {(users.data ?? []).map((user) => (
            <div
              key={user.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="truncate">{user.display_name ?? "Unnamed user"}</p>
                <p className="truncate text-xs text-muted-foreground">{user.email ?? user.id}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {user.roles.length ? user.roles.join(", ") : "No admin role"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Credits: {user.purchased_credits ?? 0} purchased · {user.daily_credits ?? 0} daily
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Add role for ${user.display_name ?? user.id}`}
                  className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                  defaultValue=""
                  onChange={(e) => {
                    const role = e.target.value as RoleOption;
                    e.currentTarget.value = "";
                    if (role && role !== "NONE")
                      setRole.mutate({ userId: user.id, role, grant: true });
                  }}
                >
                  <option value="">Grant role…</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                {user.roles.map((r) => (
                  <Button
                    key={r}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (window.confirm(`Revoke ${r} from this user?`))
                        setRole.mutate({ userId: user.id, role: r, grant: false });
                    }}
                  >
                    Revoke {r}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={adjustCredits.isPending}
                  onClick={() => {
                    const raw = window.prompt(
                      "How many credits to add? Use a minus sign to remove (e.g. -100).",
                      "100",
                    );
                    if (!raw) return;
                    const amount = Number.parseInt(raw, 10);
                    if (!Number.isFinite(amount) || amount === 0) {
                      toast.error("Enter a whole number other than 0.");
                      return;
                    }
                    adjustCredits.mutate({ userId: user.id, amount });
                  }}
                >
                  Add credits
                </Button>
                <Button
                  size="sm"
                  variant={user.suspended ? "default" : "outline"}
                  onClick={() => {
                    const next = !user.suspended;
                    if (window.confirm(`${next ? "Suspend" : "Reinstate"} this user?`))
                      suspend.mutate({ userId: user.id, suspended: next });
                  }}
                >
                  {user.suspended ? "Reinstate" : "Suspend"}
                </Button>
              </div>
            </div>
          ))}
          {users.data?.length === 0 && <EmptyState title="No users found" />}
        </div>
      )}


      {tab === "usage" && (
        <UsagePanel
          onSwap={(payload) => updateProvider.mutate(payload)}
          saving={updateProvider.isPending}
        />
      )}

      {(tab === "providers" || tab === "connectors") && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-sm font-semibold">AI services</h2>
            {providers.isError && <ErrorState message="Could not load AI services." />}
            {(providers.data ?? []).map((info) => (
              <ProviderCard
                key={`${info.kind}:${info.enabled}:${info.defaultModel}`}
                info={info}
                saving={updateProvider.isPending}
                onSave={(input) => updateProvider.mutate(input)}
              />
            ))}
          </section>
          <ResendPanel />
          <ApiKeysPanel />
          <AdminOtherKeysPanel />
          <AdminCloudflarePanel />
          <AdminConnectorsPanel />
        </div>
      )}

      {tab === "analytics" && <VisitorsPanel />}
      {tab === "ratings" && <RatingsPanel />}
      {tab === "downloads" && <DownloadsPanel />}
      {tab === "hilltopads" && <AdminProjectTags />}
      {tab === "plans" && <AdminPricingPanel />}
      {tab === "payments" && <PaymentsPanel />}
      {tab === "project-keys" && <AdminProjectKeysPanel />}
      {tab === "admin_audit_logs" && <AuditLogPanel />}


      {isTable && tab !== "admin_audit_logs" && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                {Object.keys(rows.data?.[0] ?? { info: "" }).map((key) => (
                  <th key={key} className="px-3 py-2 font-medium">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(rows.data ?? []).map((row, i) => (
                <tr key={i} className="border-b border-border/50">
                  {Object.values(row).map((value, j) => (
                    <td key={j} className="max-w-[240px] truncate px-3 py-2">
                      {String(value ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.data?.length === 0 && <p className="p-4 text-sm text-muted-foreground">No rows.</p>}
        </div>
      )}
    </div>
  );
}

type ProviderInfo = {
  kind: "text" | "image" | "video";
  provider: string;
  configured: boolean;
  enabled: boolean;
  defaultModel: string;
};

const MODELS_BY_KIND = {
  text: TEXT_MODELS,
  image: IMAGE_MODELS,
  video: VIDEO_MODELS,
} as const;

function ProviderCard({
  info,
  onSave,
  saving,
}: {
  info: ProviderInfo;
  onSave: (input: { kind: ProviderInfo["kind"]; enabled: boolean; defaultModel: string }) => void;
  saving: boolean;
}) {
  const [enabled, setEnabled] = useState(info.enabled);
  const [model, setModel] = useState(info.defaultModel);
  const options = MODELS_BY_KIND[info.kind];
  const dirty = enabled !== info.enabled || model !== info.defaultModel;

  return (
    <form
      className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_220px_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ kind: info.kind, enabled, defaultModel: model });
      }}
    >
      <div>
        <p className="text-sm font-medium capitalize">{info.kind} provider</p>
        <p className="text-xs text-muted-foreground">
          {info.provider} · {info.configured ? "Key configured" : "Key not configured"}
        </p>
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            aria-label={`Enable ${info.kind} provider`}
          />
          Enabled for users
        </label>
      </div>
      <div>
        <label className="text-xs text-muted-foreground" htmlFor={`model-${info.kind}`}>
          Default model
        </label>
        <select
          id={`model-${info.kind}`}
          className="mt-1 w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
          value={model}
          onChange={(e) => setModel(e.target.value)}
        >
          {options.some((o) => o.id === model) ? null : <option value={model}>{model}</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.id}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" size="sm" disabled={!dirty || saving}>
        Save
      </Button>
    </form>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>

    </div>
  );
}

type AuditFilters = {
  search: string;
  action: string;
  targetType: string;
  adminUserId: string;
  from: string;
  to: string;
};

const EMPTY_FILTERS: AuditFilters = {
  search: "",
  action: "",
  targetType: "",
  adminUserId: "",
  from: "",
  to: "",
};

function toIso(value: string, endOfDay = false) {
  if (!value) return undefined;
  const date = new Date(endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const PRESET_KEY = "clickai.audit.presets";

type AuditPreset = { name: string; filters: AuditFilters; limit: number };

function readPresets(): AuditPreset[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(PRESET_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as AuditPreset[]) : [];
  } catch {
    return [];
  }
}

/** Audit log with advanced filters, saved presets, shareable links and exports. */
function AuditLogPanel() {
  const navigate = useNavigate({ from: "/admin" });
  const search = Route.useSearch();

  // The URL is the source of truth so any view can be shared with another admin.
  const filters: AuditFilters = {
    search: search.search ?? "",
    action: search.action ?? "",
    targetType: search.targetType ?? "",
    adminUserId: search.adminUserId ?? "",
    from: search.from ?? "",
    to: search.to ?? "",
  };
  const limit = search.limit ?? 200;

  const [draft, setDraft] = useState<AuditFilters>(filters);
  const [presets, setPresets] = useState<AuditPreset[]>(() => readPresets());
  const [presetName, setPresetName] = useState("");

  function applyToUrl(next: AuditFilters, nextLimit = limit) {
    void navigate({
      search: (prev: AdminSearch) => ({
        ...prev,
        tab: "admin_audit_logs",
        search: next.search || undefined,
        action: next.action || undefined,
        targetType: next.targetType || undefined,
        adminUserId: next.adminUserId || undefined,
        from: next.from || undefined,
        to: next.to || undefined,
        limit: nextLimit === 200 ? undefined : nextLimit,
      }),
      replace: true,
    });
  }

  function savePresets(next: AuditPreset[]) {
    setPresets(next);
    window.localStorage.setItem(PRESET_KEY, JSON.stringify(next));
  }

  function setLimit(next: number) {
    applyToUrl(draft, next);
  }

  const facets = useQuery({ queryKey: ["admin", "audit", "facets"], queryFn: () => adminAuditFacets() });

  const logs = useQuery({
    queryKey: ["admin", "audit", filters, limit],
    queryFn: () =>
      adminListAuditLogs({
        data: {
          limit,
          ...(filters.search ? { search: filters.search } : {}),
          ...(filters.action ? { action: filters.action } : {}),
          ...(filters.targetType ? { targetType: filters.targetType } : {}),
          ...(filters.adminUserId ? { adminUserId: filters.adminUserId } : {}),
          ...(toIso(filters.from) ? { from: toIso(filters.from)! } : {}),
          ...(toIso(filters.to, true) ? { to: toIso(filters.to, true)! } : {}),
        },
      }),
  });

  const rows = logs.data ?? [];

  function exportCsv() {
    const headers = ["created_at", "action", "admin_user_id", "target_type", "target_id", "metadata"];
    const body = rows
      .map((r) => headers.map((h) => csvCell((r as Record<string, unknown>)[h])).join(","))
      .join("\n");
    download(`audit-log-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv", `${headers.join(",")}\n${body}`);
  }

  return (
    <div className="space-y-4">
      <form
        className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          applyToUrl(draft);
        }}
      >
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-search">
            Search (action, target)
          </label>
          <Input
            id="audit-search"
            className="mt-1"
            value={draft.search}
            onChange={(e) => setDraft({ ...draft, search: e.target.value })}
            placeholder="e.g. SUSPENDED"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-action">
            Action
          </label>
          <select
            id="audit-action"
            className="mt-1 w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={draft.action}
            onChange={(e) => setDraft({ ...draft, action: e.target.value })}
          >
            <option value="">All actions</option>
            {(facets.data?.actions ?? []).map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-target">
            Target type
          </label>
          <select
            id="audit-target"
            className="mt-1 w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
            value={draft.targetType}
            onChange={(e) => setDraft({ ...draft, targetType: e.target.value })}
          >
            <option value="">All targets</option>
            {(facets.data?.targetTypes ?? []).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-admin">
            Admin user ID
          </label>
          <Input
            id="audit-admin"
            className="mt-1"
            value={draft.adminUserId}
            onChange={(e) => setDraft({ ...draft, adminUserId: e.target.value })}
            placeholder="uuid"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-from">
            From
          </label>
          <Input
            id="audit-from"
            type="date"
            className="mt-1"
            value={draft.from}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground" htmlFor="audit-to">
            To
          </label>
          <Input
            id="audit-to"
            type="date"
            className="mt-1"
            value={draft.to}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 md:col-span-3">
          <Button type="submit" size="sm">
            Apply filters
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setDraft(EMPTY_FILTERS);
              applyToUrl(EMPTY_FILTERS);
            }}
          >
            Reset
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(window.location.href);
              toast.success("Shareable link copied");
            }}
          >
            Copy link
          </Button>
          <select
            aria-label="Result limit"
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            {[100, 200, 500, 1000].map((n) => (
              <option key={n} value={n}>
                Last {n}
              </option>
            ))}
          </select>
          <span className="ml-auto text-xs text-muted-foreground">{rows.length} entries</span>
          <Button type="button" size="sm" variant="outline" disabled={!rows.length} onClick={exportCsv}>
            Export CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() =>
              download(
                `audit-log-${new Date().toISOString().slice(0, 10)}.json`,
                "application/json",
                JSON.stringify(rows, null, 2),
              )
            }
          >
            Export JSON
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
        <span className="text-xs text-muted-foreground">Saved views</span>
        {presets.length ? (
          presets.map((preset) => (
            <span
              key={preset.name}
              className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setDraft(preset.filters);
                  applyToUrl(preset.filters, preset.limit);
                }}
              >
                {preset.name}
              </button>
              <button
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                className="text-muted-foreground"
                onClick={() => savePresets(presets.filter((p) => p.name !== preset.name))}
              >
                ×
              </button>
            </span>
          ))
        ) : (
          <span className="text-xs text-muted-foreground">None yet</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Input
            aria-label="Preset name"
            className="h-8 w-40"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Name this view"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!presetName.trim()}
            onClick={() => {
              const name = presetName.trim();
              savePresets([
                ...presets.filter((p) => p.name !== name),
                { name, filters, limit },
              ]);
              setPresetName("");
              toast.success("View saved");
            }}
          >
            Save view
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              {["When", "Action", "Admin", "Target", "Details"].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border/50 align-top">
                <td className="whitespace-nowrap px-3 py-2">
                  {new Date(row.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2 font-medium">{row.action}</td>
                <td className="max-w-[180px] truncate px-3 py-2">{row.admin_user_id ?? "—"}</td>
                <td className="max-w-[200px] truncate px-3 py-2">
                  {row.target_type ? `${row.target_type}: ${row.target_id ?? "—"}` : "—"}
                </td>
                <td className="max-w-[320px] truncate px-3 py-2 text-muted-foreground">
                  {row.metadata}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs.isLoading && <p className="p-4 text-sm text-muted-foreground">Loading…</p>}
        {!logs.isLoading && rows.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">No audit entries match these filters.</p>
        )}
      </div>
    </div>
  );
}

/** Per-provider spend, usage and health, with a live provider/model swap. */
function UsagePanel({
  onSwap,
  saving,
}: {
  onSwap: (payload: { kind: "text" | "image" | "video"; enabled: boolean; defaultModel: string }) => void;
  saving: boolean;
}) {
  const [days, setDays] = useState(7);
  const usage = useQuery({
    queryKey: ["admin", "usage", days],
    queryFn: () => adminUsageDashboard({ data: { days } }),
  });

  if (usage.isError) return <ErrorState message="Could not load usage." />;
  const data = usage.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[1, 7, 30].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>
            Last {d}d
          </Button>
        ))}
      </div>

      {data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label="Requests" value={data.totals.requests} />
          <Metric label="Estimated spend" value={`$${data.totals.estimatedSpend.toFixed(2)}`} />
          <Metric label="Errors logged" value={data.totals.errors} />
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border text-muted-foreground">
            <tr>
              {["Provider", "Requests", "Input tokens", "Output tokens", "Jobs", "Failures", "Health", "Est. spend"].map(
                (h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {(data?.providers ?? []).map((p) => (
              <tr key={p.provider} className="border-b border-border/50">
                <td className="px-3 py-2 font-medium">{p.provider}</td>
                <td className="px-3 py-2">{p.requests}</td>
                <td className="px-3 py-2">{p.inputTokens.toLocaleString()}</td>
                <td className="px-3 py-2">{p.outputTokens.toLocaleString()}</td>
                <td className="px-3 py-2">{p.jobs}</td>
                <td className="px-3 py-2">
                  {p.failedJobs} ({p.failureRate}%)
                </td>
                <td className="px-3 py-2">
                  <span
                    className={
                      p.health === "healthy"
                        ? "text-emerald-500"
                        : p.health === "watch"
                          ? "text-amber-500"
                          : "text-destructive"
                    }
                  >
                    {p.health}
                  </span>
                </td>
                <td className="px-3 py-2">${p.estimatedSpend.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data?.providers.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">No usage recorded in this window.</p>
        )}
      </div>

      <div className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">Swap providers live</h2>
        <p className="text-xs text-muted-foreground">
          Changing the default model takes effect on the next request. Secrets stay on the server.
        </p>
        {(data?.settings ?? []).map((s) => (
          <div key={s.kind} className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-xs uppercase text-muted-foreground">{s.kind}</span>
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              defaultValue={s.defaultModel}
              onChange={(e) => onSwap({ kind: s.kind, enabled: s.enabled, defaultModel: e.target.value })}
              disabled={saving}
            >
              {MODELS_BY_KIND[s.kind].map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => onSwap({ kind: s.kind, enabled: !s.enabled, defaultModel: s.defaultModel })}
            >
              {s.enabled ? "Disable" : "Enable"}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}


const KEY_LABELS: Record<string, { title: string; hint: string; withBase?: boolean }> = {
  gemini: {
    title: "Google Gemini API key",
    hint: "Powers chat. Get it at aistudio.google.com.",
  },
  openai: {
    title: "OpenAI API key",
    hint: "Image generation/editing and platform text fallback. Get it at platform.openai.com.",
  },
  sandbox: { title: "E2B API key", hint: "Isolated project execution. Get it from e2b.dev." },
  daytona: { title: "Daytona API key", hint: "Alternative code sandbox. Get it from app.daytona.io. Used when no E2B key is saved." },
  fly_token: { title: "Fly.io API token", hint: "Backup code sandbox. Create with `fly tokens create org` at fly.io." },
  fly_app: { title: "Fly.io app name", hint: "An empty Fly.io app (fly apps create) where code runs start." },
  text: { title: "Text / chat API key", hint: "Powers Code Studio and the project builder." },
  image: { title: "Image API key", hint: "Powers Image Studio." },
  video: { title: "Video API key", hint: "Powers Video Studio.", withBase: true },
  stripe: {
    title: "Stripe secret key",
    hint: "Takes payments for credit packs and plans (starts with sk_live_ or sk_test_).",
  },
  stripe_webhook: {
    title: "Stripe webhook signing secret",
    hint: "Confirms payments and adds credits automatically (starts with whsec_).",
  },
  stripe_publishable: {
    title: "Stripe publishable key",
    hint: "Public key used by the payment button (starts with pk_).",
  },
  payment_button_id: {
    title: "Stripe buy button ID",
    hint: "The ID of your Stripe buy button (starts with buy_btn_).",
  },
  livekit_url: {
    title: "LiveKit URL",
    hint: "e.g. wss://your-project.livekit.cloud or your own server.",
  },
  livekit_key: { title: "LiveKit API key", hint: "For live voice and video rooms." },
  livekit_secret: { title: "LiveKit API secret", hint: "Stays on the server." },
  github_client_id: {
    title: "GitHub OAuth Client ID",
    hint: "From github.com/settings/developers → OAuth Apps. Callback URL: https://pelluxai.com/api/public/github/callback",
  },
  github_client_secret: { title: "GitHub OAuth Client secret", hint: "Stays on the server." },
  supabase_client_id: {
    title: "Supabase OAuth Client ID",
    hint: "From supabase.com → Organization settings → OAuth Apps. Callback URL: https://pelluxai.com/api/public/supabase/callback",
  },
  supabase_client_secret: { title: "Supabase OAuth Client secret", hint: "Stays on the server." },
  grok: { title: "Grok (xAI) API key", hint: "Get it at console.x.ai." },
  anthropic: { title: "Anthropic Claude API key", hint: "Get it at console.anthropic.com." },
  lovable: { title: "Lovable AI Gateway key", hint: "Platform AI gateway key." },
  resend: { title: "Resend API key", hint: "Sends emails through your Resend account (starts with re_). Test it in the Email (Resend) box above." },
  elevenlabs: { title: "ElevenLabs API key", hint: "Voice and text-to-speech." },
  cloud_mgmt_token: { title: "Supabase management token", hint: "sbp_… token. Lets owners click Enable backend to create a Supabase project for their app." },
  cloud_org_slug: { title: "Supabase organization slug", hint: "Organization the app backends are created in." },
  storage_endpoint: {
    title: "File storage endpoint",
    hint: "S3-compatible address, e.g. https://<account>.r2.cloudflarestorage.com or https://s3.amazonaws.com.",
  },
  storage_bucket: { title: "File storage bucket name", hint: "Where uploaded photos and videos are kept." },
  storage_access_key: { title: "File storage access key ID", hint: "From your S3 / R2 dashboard." },
  storage_secret_key: { title: "File storage secret access key", hint: "Stays on the server." },
  namecheap_api_user: { title: "Namecheap API user", hint: "Your Namecheap username." },
  namecheap_api_key: { title: "Namecheap API key", hint: "Namecheap → Profile → Tools → API Access." },
  namecheap_client_ip: { title: "Namecheap whitelisted client IP", hint: "The IPv4 address you whitelisted in Namecheap API Access." },
};

const KEY_ORDER = [
  "gemini",
  "openai",
  "sandbox",
  "daytona",
  "fly_token",
  "fly_app",
  "stripe",
  "stripe_webhook",
  "stripe_publishable",
  "livekit_url",
  "livekit_key",
  "livekit_secret",
  "github_client_id",
  "github_client_secret",
  "supabase_client_id",
  "supabase_client_secret",
  "payment_button_id",
  "grok",
  "anthropic",
  "lovable",
  "resend",
  "elevenlabs",
  "cloud_mgmt_token",
  "cloud_org_slug",
  "namecheap_api_user",
  "namecheap_api_key",
  "namecheap_client_ip",
] as const;

/** Write-only key management: values are stored server-side and never read back. */
function ApiKeysPanel() {
  const [oauthDrafts, setOauthDrafts] = useState<{ clientId?: string; clientSecret?: string }>({});
  const testOAuth = useServerFn(adminTestSupabaseOAuth);
  const oauthTest = useMutation({ mutationFn: (draft: { clientId?: string; clientSecret?: string }) => testOAuth({ data: draft }) });
  const updateOAuthDraft = (field: "clientId" | "clientSecret", value: string | undefined) => {
    oauthTest.reset();
    setOauthDrafts((current) => {
      const next = { ...current };
      if (value === undefined) delete next[field];
      else next[field] = value;
      return next;
    });
  };
  const queryClient = useQueryClient();
  const keys = useQuery({ queryKey: ["admin", "provider-keys"], queryFn: () => adminProviderKeys() });

  const save = useMutation({
    mutationFn: (input: { kind: string; apiKey?: string; baseUrl?: string; clear?: boolean }) =>
      adminSetProviderKey({ data: input }),
    onSuccess: async () => {
      toast.success("API key saved");
      await queryClient.invalidateQueries({ queryKey: ["admin", "provider-keys"] });
      await queryClient.invalidateQueries({ queryKey: ["admin", "providers"] });
      await queryClient.invalidateQueries({ queryKey: ["providers"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });

  const statusOf = (kind: string) => (keys.data ?? []).find((k) => k.kind === kind);

  return (
    <section className="space-y-3">
      <section className="space-y-3 rounded-xl border border-border p-3" aria-label="Supabase OAuth credentials">
        <div>
          <h2 className="text-sm font-semibold">Supabase OAuth credentials</h2>
          <p className="text-xs text-muted-foreground">Edit your Client ID or Client secret separately. Saved secrets cannot be revealed; Show only reveals your new entry.</p>
        </div>
        {(["supabase_client_id", "supabase_client_secret"] as const).map((kind) => (
          <KeyForm key={kind} kind={kind} status={statusOf(kind)} saving={save.isPending || oauthTest.isPending} onSave={(payload) => save.mutateAsync(payload)} onDraftChange={(value) => updateOAuthDraft(kind === "supabase_client_id" ? "clientId" : "clientSecret", value)} />
        ))}
        <Button type="button" variant="outline" disabled={save.isPending || oauthTest.isPending} onClick={() => oauthTest.mutate(oauthDrafts)}>
          {oauthTest.isPending ? "Testing credentials…" : "Test credentials"}
        </Button>
        <p className="text-xs text-muted-foreground">Tests new entries where you are editing, and saved values for unchanged fields. Testing never saves changes or connects an account.</p>
        {oauthTest.isError && <p role="alert" className="text-sm text-destructive">Could not run the test. Check your Admin permission, wait a minute if you tested repeatedly, and retry.</p>}
        {oauthTest.data && <div role="status" className="space-y-2 rounded-lg border border-border p-3 text-sm">
          {oauthTest.data.checks.map((check) => <p key={check.name} className={check.status === "error" ? "text-destructive" : "text-foreground"}>
            <strong>{check.name} — {check.status === "pass" ? "Passed" : check.status === "error" ? "Fix needed" : "Check required"}:</strong> {check.message}
          </p>)}
          <p className="break-all text-xs text-muted-foreground">Required callback: {oauthTest.data.callback}</p>
        </div>}
      </section>
      <h2 className="text-sm font-semibold">API keys</h2>
      {KEY_ORDER.filter((kind) => kind !== "supabase_client_id" && kind !== "supabase_client_secret").map((kind) => (
        <KeyForm
          key={kind}
          kind={kind}
          status={statusOf(kind)}
          saving={save.isPending}
          onSave={(payload) => save.mutateAsync(payload)}
        />
      ))}
      <div className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
        <p className="mb-1 font-medium text-foreground">Payment confirmation address</p>
        <p>
          In your payment dashboard add a webhook for the event{" "}
          <code className="text-foreground">checkout.session.completed</code> (plus{" "}
          <code className="text-foreground">customer.subscription.created/updated/deleted</code> for the
          monthly developer plan) pointing at:
        </p>
        <code className="mt-1 block break-all text-foreground">{`${SITE_URL}/api/public/stripe-webhook`}</code>
        <p className="mt-2">
          Then paste the signing secret it gives you into the box above. Credits are added to the
          buyer automatically once a payment succeeds.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Saved keys are private. Only a masked preview (first and last 4 characters) is shown. Every change is written to the audit log.
      </p>
    </section>
  );
}

function KeyForm({
  kind,
  status,
  saving,
  onSave,
  onDraftChange,
}: {
  kind: (typeof KEY_ORDER)[number];
  status:
    | { configured: boolean; source: string; preview?: string | null; baseUrl: string | null; updatedAt: string | null }
    | undefined;
  saving: boolean;
  onSave: (input: { kind: string; apiKey?: string; baseUrl?: string; clear?: boolean }) => Promise<unknown>;
  onDraftChange?: (value: string | undefined) => void;
}) {
  const meta = KEY_LABELS[kind];
  const [value, setValue] = useState("");
  const [baseUrl, setBaseUrl] = useState(status?.baseUrl ?? "");
  const isSupabaseOAuth = kind === "supabase_client_id" || kind === "supabase_client_secret";
  const [editing, setEditing] = useState(false);
  const [showEntry, setShowEntry] = useState(false);
  const inputVisible = !isSupabaseOAuth || !status?.configured || editing;

  if (!meta) return null;

  return (
    <form
      className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[1fr_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await onSave({ kind, apiKey: value, ...(meta.withBase && baseUrl ? { baseUrl } : {}) });
          setValue("");
          onDraftChange?.(undefined);
          setEditing(false);
          setShowEntry(false);
        } catch {
          // The mutation displays the error; preserve the draft for retry.
        }
      }}
    >
      <div className="space-y-2">
        <div>
          <p className="text-sm font-medium">{meta.title}</p>
          <p className="text-xs text-muted-foreground">
            {meta.hint}{" "}
            {status?.configured
              ? `Configured (${status.source === "admin" ? `saved in Admin${status.updatedAt ? ` on ${new Date(status.updatedAt).toLocaleString()}` : ""}` : "from server environment"})`
              : "Not configured"}
          </p>
          {status?.preview && (
            <code className="mt-1 inline-block rounded bg-muted px-2 py-0.5 text-xs text-foreground">{status.preview}</code>
          )}
        </div>
        {inputVisible && <Input
          type={isSupabaseOAuth && showEntry ? "text" : "password"}
          autoComplete="off"
          disabled={saving}
          placeholder={status?.configured ? "Enter a new key to replace" : "Paste API key"}
          value={value}
          onChange={(e) => { setValue(e.target.value); onDraftChange?.(e.target.value); }}
          aria-label={meta.title}
        />}
        {isSupabaseOAuth && inputVisible && (
          <Button type="button" size="sm" variant="outline" disabled={saving} aria-label={`${showEntry ? "Hide" : "Show"} new ${meta.title}`} onClick={() => setShowEntry((shown) => !shown)}>
            {showEntry ? "Hide" : "Show"} new entry
          </Button>
        )}
        {meta.withBase && (
          <Input
            type="url"
            placeholder="Base URL (optional)"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            aria-label={`${meta.title} base URL`}
          />
        )}
      </div>
      <div className="flex gap-2">
        {inputVisible ? <>
          <Button type="submit" size="sm" disabled={value.trim().length < 3 || saving}>
            {isSupabaseOAuth ? "Save changes" : "Save key"}
          </Button>
          {isSupabaseOAuth && editing && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => { setValue(""); onDraftChange?.(undefined); setShowEntry(false); setEditing(false); }}>Cancel</Button>}
        </> : <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => { setEditing(true); onDraftChange?.(""); }}>Edit</Button>}
        {status?.source === "admin" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={async () => {
              try {
                await onSave({ kind, clear: true });
                setValue(""); onDraftChange?.(undefined); setEditing(false); setShowEntry(false);
              } catch {
                // The mutation displays the error.
              }
            }}
          >
            Clear
          </Button>
        )}
      </div>
    </form>
  );
}

/** Daily AI usage, estimated cost and a live feed of the newest chat messages. */
function AiDashboardPanel() {
  const [days, setDays] = useState(14);
  const q = useQuery({
    queryKey: ["admin", "ai-dashboard", days],
    queryFn: () => adminAiDashboard({ data: { days } }),
    refetchInterval: 20_000,
  });

  if (q.isError) return <ErrorState message="Could not load AI usage." />;
  if (!q.data) return <p className="text-sm text-muted-foreground">Loading AI usage…</p>;

  const { daily, totals, feed } = q.data;
  const peak = Math.max(1, ...daily.map((d) => d.requests + d.generations));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">AI activity</h2>
        {[7, 14, 30].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>
            {d}d
          </Button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Metric label="AI requests" value={totals.requests} />
        <Metric label="Generations" value={totals.generations} />
        <Metric label="Tokens" value={totals.tokens} />
        <Metric label="Estimated cost" value={`$${totals.cost.toFixed(2)}`} />
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-sm font-medium">Daily volume &amp; cost</p>
        <div className="flex h-40 items-end gap-1">
          {daily.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full rounded-t bg-primary/70"
                style={{ height: `${((d.requests + d.generations) / peak) * 100}%` }}
                title={`${d.day}: ${d.requests} requests, ${d.generations} generations, $${d.cost.toFixed(4)}`}
              />
              <span className="text-[10px] text-muted-foreground">{d.day.slice(5)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-sm font-medium">Live chat feed</p>
        {feed.length === 0 ? (
          <EmptyState title="No messages yet" description="Chat activity will stream in here." />
        ) : (
          <ul className="max-h-80 space-y-2 overflow-auto text-sm">
            {feed.map((m) => (
              <li key={m.id} className="rounded-lg border border-border/60 p-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{m.email}</span>
                  <span>{m.role}</span>
                  <span>{new Date(m.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-muted-foreground">{m.excerpt}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

const PAYMENT_KEYS = ["stripe", "stripe_publishable", "stripe_webhook", "payment_button_id"] as const;

/** Stripe setup in one place: keys, a live connection test, webhook address and recent payments. */
function PaymentsPanel() {
  const queryClient = useQueryClient();
  const keys = useQuery({ queryKey: ["admin", "provider-keys"], queryFn: () => adminProviderKeys() });
  const payments = useQuery({ queryKey: ["admin", "payments"], queryFn: () => adminRecentPayments() });
  const test = useMutation({ mutationFn: () => adminTestPayments() });
  const save = useMutation({
    mutationFn: (input: { kind: string; apiKey?: string; baseUrl?: string; clear?: boolean }) =>
      adminSetProviderKey({ data: input }),
    onSuccess: async () => {
      toast.success("Payment key saved");
      test.reset();
      await queryClient.invalidateQueries({ queryKey: ["admin", "provider-keys"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });
  const statusOf = (kind: string) => (keys.data ?? []).find((k) => k.kind === kind);
  const r = test.data;

  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Stripe connection</h2>
            <p className="text-xs text-muted-foreground">Checks the saved secret key with Stripe.</p>
          </div>
          <Button size="sm" disabled={test.isPending} onClick={() => test.mutate()}>
            {test.isPending ? "Testing…" : "Test connection"}
          </Button>
        </div>
        {r && (
          <p className={`text-sm ${r.ok ? "text-primary" : "text-destructive"}`}>
            {r.ok ? `Connected (${r.live ? "live mode" : "test mode"}).` : r.error}{" "}
            {r.webhook ? "Webhook signing secret saved." : "Webhook signing secret missing — payment fulfillment and annual domain billing need this secret."}
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Stripe keys</h2>
        {PAYMENT_KEYS.map((kind) => (
          <KeyForm key={kind} kind={kind} status={statusOf(kind)} saving={save.isPending} onSave={(p) => save.mutateAsync(p)} />
        ))}
        <div className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">Stripe webhook endpoint</p>
          <p>
            Add a webhook in Stripe for <code className="text-foreground">checkout.session.completed</code>, <code className="text-foreground">checkout.session.async_payment_succeeded</code>,{" "}
            <code className="text-foreground">customer.subscription.created</code>, <code className="text-foreground">customer.subscription.updated</code>, <code className="text-foreground">customer.subscription.deleted</code>,{" "}
            <code className="text-foreground">invoice.paid</code> and <code className="text-foreground">invoice.payment_failed</code> pointing at:
          </p>
          <code className="mt-1 block break-all text-foreground">{`${SITE_URL}/api/public/stripe-webhook`}</code>
          <p className="mt-2">Pack prices and buy button IDs are set in the Plans &amp; Pricing tab.</p>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Recent payments</h2>
        {payments.isError && <ErrorState message="Could not load payments." />}
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-muted-foreground">
              <tr>{["Date", "User", "Pack", "Credits", "Amount", "Status"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {(payments.data ?? []).map((p) => (
                <tr key={p.id} className="border-b border-border/50">
                  <td className="px-3 py-2">{new Date(p.created_at).toLocaleString()}</td>
                  <td className="max-w-[140px] truncate px-3 py-2">{p.user_id}</td>
                  <td className="px-3 py-2">{p.pack_id}</td>
                  <td className="px-3 py-2">{p.credits}</td>
                  <td className="px-3 py-2">${(p.amount_cents / 100).toFixed(2)}</td>
                  <td className="px-3 py-2">{p.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {payments.data?.length === 0 && <p className="p-4 text-sm text-muted-foreground">No payments yet.</p>}
        </div>
      </section>
    </div>
  );
}

/** Email (Resend): shows whether a key is saved and sends a test to the admin's own inbox. */
function ResendPanel() {
  const keys = useQuery({ queryKey: ["admin", "provider-keys"], queryFn: () => adminProviderKeys() });
  const status = (keys.data ?? []).find((k) => k.kind === "resend");
  const [from, setFrom] = useState("");
  const test = useMutation({
    mutationFn: () => adminTestResend({ data: from.trim() ? { from: from.trim() } : {} }),
    onSuccess: (r) => (r.ok ? toast.success(`Test email sent to ${r.to}`) : toast.error(r.error)),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Email (Resend)</h2>
        <span className={status?.configured ? "text-xs text-primary" : "text-xs text-muted-foreground"}>
          {status?.configured ? `Connected · ${status.preview ?? "key saved"}` : "Not connected"}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Paste your Resend API key in API keys below, then send a test email to your own address. Use a sender on a domain verified in Resend, or leave it empty to use Resend's test sender.
      </p>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); test.mutate(); }}>
        <Input type="email" placeholder="Sender, e.g. hello@yourdomain.com (optional)" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Sender address" />
        <Button type="submit" size="sm" disabled={test.isPending || !status?.configured}>
          {test.isPending ? "Sending…" : "Send test email"}
        </Button>
      </form>
    </section>
  );
}


const PLATFORM_NAMES: Record<string, string> = { x: "X", tiktok: "TikTok", youtube: "YouTube", instagram: "Instagram", facebook: "Facebook", unknown: "Other / not a link" };

function DownloadsPanel() {
  const [days, setDays] = useState(7);
  const q = useQuery({ queryKey: ["admin-vibesave-downloads", days], queryFn: () => adminVibesaveDownloads({ data: { days } }) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {[1, 7, 30, 90].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>{d === 1 ? "24 hours" : `${d} days`}</Button>
        ))}
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.error ? <ErrorState message="Could not load download stats" /> : !q.data?.platforms.length ? (
        <EmptyState title="No download attempts yet" description="Attempts appear here as soon as visitors paste a link on VibeSave." />
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left"><tr><th className="p-2">Platform</th><th className="p-2">Attempts</th><th className="p-2">Worked</th><th className="p-2">Failed</th><th className="p-2">Bad link</th><th className="p-2">Success rate</th></tr></thead>
              <tbody>
                {q.data.platforms.map((p) => {
                  const real = p.success + p.failed;
                  return (
                    <tr key={p.platform} className="border-t border-border">
                      <td className="p-2 font-medium">{PLATFORM_NAMES[p.platform] ?? p.platform}</td>
                      <td className="p-2">{p.attempts}</td>
                      <td className="p-2 text-green-600">{p.success}</td>
                      <td className="p-2 text-red-600">{p.failed}</td>
                      <td className="p-2 text-muted-foreground">{p.invalid}</td>
                      <td className="p-2">{real ? `${Math.round((p.success / real) * 100)}%` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {q.data.topFailures.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">Most common failures</h3>
              <ul className="space-y-1 text-sm">{q.data.topFailures.map((f) => <li key={f.reason} className="flex justify-between gap-4"><span className="min-w-0 break-words">{f.reason}</span><span className="shrink-0 text-muted-foreground">{f.count}</span></li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function RatingsPanel() {
  const [filter, setFilter] = useState<"all" | "up" | "down">("all");
  const q = useQuery({ queryKey: ["admin-reply-feedback", filter], queryFn: () => adminReplyFeedback({ data: { rating: filter } }) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "up", "down"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-sm ${filter === f ? "border-primary bg-primary/10" : "border-border"}`}>
            {f === "all" ? "All" : f === "up" ? `👍 ${q.data?.up ?? ""}` : `👎 ${q.data?.down ?? ""}`}
          </button>
        ))}
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.error ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> : !q.data?.rows.length ? <p className="text-sm text-muted-foreground">No ratings yet.</p> : (
        <ul className="space-y-3">
          {q.data.rows.map((r) => (
            <li key={r.id} className="space-y-1 rounded-xl border border-border bg-card p-3 text-sm">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs text-muted-foreground"><span className="truncate">{r.rating === "up" ? "👍" : "👎"} {r.project} · {r.kind === "build" ? "Build" : "Chat"}</span><span className="shrink-0">{new Date(r.at).toLocaleString()}</span></div>
              <p className="font-medium break-words">{r.prompt}</p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">{r.reply}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VisitorsPanel() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["admin-visits", days], queryFn: () => adminVisitAnalytics({ data: { days } }) });
  const names = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const country = (c: string) => { try { return c.length === 2 ? names?.of(c) ?? c : c; } catch { return c; } };
  const List = ({ title, rows, fmt }: { title: string; rows: Array<{ label: string; value: number }>; fmt?: (s: string) => string }) => {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return (
      <div className="rounded-xl border border-border bg-card p-4">
        <h3 className="mb-3 text-sm font-semibold">{title}</h3>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No data yet.</p> : (
          <ul className="space-y-2">
            {rows.map((r) => (
              <li key={r.label} className="text-sm">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><span className="truncate">{fmt ? fmt(r.label) : r.label}</span><span className="shrink-0 tabular-nums text-muted-foreground">{r.value}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {[1, 7, 30, 90].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>{d === 1 ? "Today" : `Last ${d} days`}</Button>
        ))}
      </div>
      {q.isLoading && <p className="text-sm text-muted-foreground">Loading visitors…</p>}
      {q.error && <ErrorState message="Could not load visitors." />}
      {q.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Visits" value={q.data.visits} />
            <Metric label="Page views" value={q.data.pageViews} />
            <Metric label="Countries" value={q.data.countries.length} />
          </div>
          <List title="Visits per day" rows={q.data.daily.map((d) => ({ label: d.date, value: d.visits }))} />
          <div className="grid gap-4 md:grid-cols-2">
            <List title="Countries" rows={q.data.countries} fmt={country} />
            <List title="Top pages" rows={q.data.pages} />
            <List title="Devices" rows={q.data.devices} />
            <List title="Where visitors came from" rows={q.data.sources} />
          </div>
          <p className="text-xs text-muted-foreground">A visit is one browser session. Counting started when this tab was added.</p>
        </>
      )}
    </div>
  );
}
