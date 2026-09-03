import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { getMyAdminRoles } from "@/lib/admin.functions";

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
  const { data } = useQuery({
    queryKey: ["admin-roles"],
    queryFn: () => getMyAdminRoles(),
    staleTime: 60_000,
  });

  return (
    <AppShell isAdmin={(data?.roles.length ?? 0) > 0}>
      <Outlet />
    </AppShell>
  );
}
