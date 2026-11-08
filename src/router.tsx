import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { routeTree } from "./routeTree.gen";
import { installModuleLoadRecovery } from "./lib/module-load-recovery";

function isUnauthorized(error: unknown) {
  if (error instanceof Response) return error.status === 401;
  const msg = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return /^Unauthorized/i.test(msg) || /\b401\b/.test(msg);
}

let redirecting = false;
function handleSessionExpired(error: unknown) {
  if (typeof window === "undefined" || !isUnauthorized(error) || redirecting) return;
  if (window.location.pathname.startsWith("/auth")) return;
  redirecting = true;
  toast.error("Your session expired. Please sign in again.");
  void import("@/integrations/supabase/client").then(async ({ supabase }) => {
    // Try a silent refresh first; only send the user to sign-in if it fails.
    const { data } = await supabase.auth.refreshSession();
    const last = Number(sessionStorage.getItem("pellux-auth-reload") || 0);
    if (data.session && Date.now() - last > 60_000) {
      sessionStorage.setItem("pellux-auth-reload", String(Date.now()));
      window.location.reload();
      return;
    }
    await supabase.auth.signOut().catch(() => undefined);
    window.location.replace("/auth?mode=signin");
  });
}

export const getRouter = () => {
  installModuleLoadRecovery();
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handleSessionExpired }),
    mutationCache: new MutationCache({ onError: handleSessionExpired }),
    defaultOptions: {
      queries: { retry: (count, error) => !isUnauthorized(error) && count < 2 },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
  });

  return router;
};
