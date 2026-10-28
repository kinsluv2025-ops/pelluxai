import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { getMyAdminRoles } from "@/lib/admin.functions";
import { WelcomeDialog } from "@/components/welcome-dialog";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth", search: { mode: "signin" } });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => getMyAdminRoles(),
    staleTime: 60_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
  });

  // "check failed" must never be rendered as "you are not an admin".
  const adminStatus = isPending
    ? "loading"
    : isError
      ? "error"
      : (data?.roles.length ?? 0) > 0
        ? "admin"
        : "none";

  return (
    <AppShell
      isAdmin={adminStatus === "admin"}
      adminStatus={adminStatus}
      onRetryAdmin={() => void refetch()}
      adminRetrying={isFetching}
    >
      <Outlet />
      <WelcomeDialog />
    </AppShell>
  );
}
