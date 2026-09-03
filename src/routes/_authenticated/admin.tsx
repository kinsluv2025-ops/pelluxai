import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState, ErrorState, PageHeader } from "@/components/app-shell";
import {
  adminListTable,
  adminListUsers,
  adminOverview,
  adminProviders,
  adminSetSuspended,
} from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Click AI" },
      { name: "description", content: "Operational dashboard for Click AI administrators." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

const TABLES = [
  { id: "conversations", label: "Conversations" },
  { id: "projects", label: "Projects" },
  { id: "generations", label: "Generations" },
  { id: "api_usage", label: "Usage" },
  { id: "error_logs", label: "Errors" },
  { id: "admin_audit_logs", label: "Audit logs" },
] as const;

function AdminPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"dashboard" | "users" | "providers" | (typeof TABLES)[number]["id"]>(
    "dashboard",
  );
  const [search, setSearch] = useState("");

  const overview = useQuery({ queryKey: ["admin", "overview"], queryFn: () => adminOverview() });

  const users = useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () => adminListUsers({ data: search ? { search } : {} }),
    enabled: tab === "users",
  });

  const providers = useQuery({
    queryKey: ["admin", "providers"],
    queryFn: () => adminProviders(),
    enabled: tab === "providers",
  });

  const isTable = TABLES.some((t) => t.id === tab);
  const rows = useQuery<Array<Record<string, unknown>>>({
    queryKey: ["admin", "table", tab],
    queryFn: () => adminListTable({ data: { table: tab as (typeof TABLES)[number]["id"] } }),
    enabled: isTable,
  });

  const suspend = useMutation({
    mutationFn: (input: { userId: string; suspended: boolean }) => adminSetSuspended({ data: input }),
    onSuccess: async () => {
      toast.success("User updated");
      await queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Not permitted."),
  });

  if (overview.isError) {
    return <ErrorState message="You do not have access to the admin area." />;
  }

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title="Admin"
        description={overview.data ? `Signed in as ${overview.data.role}` : "Operational overview"}
      />

      <div className="mb-6 flex flex-wrap gap-2">
        {(
          [
            { id: "dashboard", label: "Dashboard" },
            { id: "users", label: "Users" },
            ...TABLES,
            { id: "providers", label: "Providers" },
          ] as Array<{ id: typeof tab; label: string }>
        ).map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => setTab(t.id)}>
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "dashboard" && overview.data && (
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
      )}

      {tab === "users" && (
        <div className="space-y-3">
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
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-3 text-sm"
            >
              <div className="min-w-0">
                <p className="truncate">{user.display_name ?? "Unnamed user"}</p>
                <p className="truncate text-xs text-muted-foreground">{user.id}</p>
              </div>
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
          ))}
          {users.data?.length === 0 && <EmptyState title="No users found" />}
        </div>
      )}

      {tab === "providers" && (
        <ul className="space-y-2 text-sm">
          {providers.data &&
            Object.entries(providers.data).map(([kind, info]) => (
              <li
                key={kind}
                className="flex justify-between rounded-xl border border-border bg-card p-3"
              >
                <span className="capitalize">{kind}</span>
                <span className="text-muted-foreground">
                  {info.configured ? "Configured" : "Not configured"}
                </span>
              </li>
            ))}
          <p className="text-xs text-muted-foreground">Secret values are never exposed here.</p>
        </ul>
      )}

      {isTable && (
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

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold">{value.toLocaleString()}</p>
    </div>
  );
}
