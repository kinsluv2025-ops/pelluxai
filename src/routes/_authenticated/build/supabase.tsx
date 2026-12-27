import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, PageHeader } from "@/components/app-shell";
import { ConnectSupabaseLink } from "@/components/connect-supabase-link";
import { SupabaseAccountControls } from "@/components/supabase-account-controls";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getSupabaseOAuthStatus, listSupabaseProjects } from "@/lib/supabase-oauth.functions";

export const Route = createFileRoute("/_authenticated/build/supabase")({
  validateSearch: (search: Record<string, unknown>): { code?: string; state?: string } => ({
    ...(typeof search["code"] === "string" ? { code: search["code"] } : {}),
    ...(typeof search["state"] === "string" ? { state: search["state"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Choose a Supabase project — Pellux AI" },
      { name: "description", content: "Pick the Supabase project to connect to your Pellux AI project." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Choose a Supabase project — Pellux AI" },
      { property: "og:description", content: "Manage your Supabase connection without removing existing app data." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SupabasePickerPage,
});

async function sessionToken() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session expired. Sign in again to continue.");
  return token;
}

type Saved = { projectId: string; projectName: string; url: string; appUpdated: boolean; ref: string };

function SupabasePickerPage() {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [candidate, setCandidate] = useState<{ ref: string; name: string } | null>(null);
  const queryClient = useQueryClient();
  const navigate = Route.useNavigate();
  const { code, state } = Route.useSearch();

  // Supabase's approval comes back as a one-time code; it is finished here, for the signed-in account only.
  // Plain state, not a mutation: clearing the code from the address re-renders this page mid-request, and the
  // result must still arrive afterwards or the page would stay on "Finishing" for ever.
  const [finish, setFinish] = useState<{ status: "idle" | "pending" | "done" } | { status: "error"; message: string }>({ status: "idle" });
  const finishStarted = useRef(false);
  useEffect(() => {
    if (!code || !state || finishStarted.current) return;
    finishStarted.current = true;
    setFinish({ status: "pending" });
    void (async () => {
      const fallback = "Supabase could not be connected. Please try again.";
      try {
        const res = await fetch("/api/supabase/finish", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${await sessionToken()}` },
          body: JSON.stringify({ code, state }),
        });
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (!res.ok) throw new Error(body?.error ?? fallback);
        setFinish({ status: "done" });
        toast.success("Supabase connected");
      } catch (e) {
        setFinish({ status: "error", message: e instanceof Error && e.message ? e.message : fallback });
      }
      void queryClient.invalidateQueries({ queryKey: ["supabase-oauth"] });
    })();
    void navigate({ to: ".", search: {}, replace: true });
  }, [code, state, navigate, queryClient]);
  const finishing = finish.status === "pending" || Boolean(code && state && finish.status === "idle");

  const account = useQuery({
    queryKey: ["supabase-oauth", "status"],
    queryFn: () => getSupabaseOAuthStatus(),
    enabled: !finishing,
  });
  const target = account.data?.target ?? null;
  const ready = Boolean(account.data?.connected && target);
  const supabaseProjects = useQuery({
    queryKey: ["supabase-oauth", "projects"],
    queryFn: () => listSupabaseProjects(),
    enabled: ready,
    retry: false,
  });

  const select = useMutation({
    mutationFn: async (ref: string) => {
      const res = await fetch("/api/supabase/select", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await sessionToken()}` },
        body: JSON.stringify({ ref, projectId: target?.id }),
      });
      const body = (await res.json().catch(() => null)) as (Omit<Saved, "ref"> & { error?: string }) | null;
      if (!res.ok || !body) throw new Error(body?.error ?? "Could not save the connection.");
      return { ...body, ref };
    },
    onSuccess: (result) => {
      setSaved(result);
      setCandidate(null);
      void queryClient.invalidateQueries({ queryKey: ["supabase-oauth", "status"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["project", result.projectId] });
      toast.success(`Connected to ${result.projectName}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the connection."),
  });

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <PageHeader title="Choose a Supabase project" description="Pick the Supabase project your Pellux project should use." />
      <div className="mb-4"><SupabaseAccountControls disabled={select.isPending || finishing} /></div>

      {finish.status === "error" && (
        <p role="alert" className="mb-4 rounded-xl border border-destructive/40 bg-card p-4 text-sm text-destructive">
          {finish.message}
        </p>
      )}
      {finishing ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Finishing your Supabase connection…</p>
      ) : account.isLoading ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : account.isError ? (
        <p role="alert" className="text-sm text-destructive">Could not check your Supabase connection. Reload the page to try again.</p>
      ) : !ready || !target ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
          <p className="text-muted-foreground">
            {account.data?.available
              ? "Start from one of your projects: choose Connect Supabase on the Projects page and pick the project to connect."
              : "Supabase connect is not set up yet. The Supabase keys need to be added first."}
          </p>
          <Button asChild size="sm" variant="outline">
            <Link to="/build">Go to Projects</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4 text-sm">
            <p className="text-muted-foreground">Connecting to</p>
            <p className="truncate font-medium">{target.name}</p>
            {target.supabase_url && <p className="mt-2 break-all text-muted-foreground">Current saved connection: {target.supabase_url}</p>}
            <p className="mt-2 text-muted-foreground">Browsing changes nothing. A different existing backend is protected and cannot be overwritten here. This does not migrate accounts or data.</p>
          </div>

          {saved && (
            <div role="status" className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 rounded-xl border border-primary/40 bg-card p-4 text-sm">
              <CheckCircle2 className="mt-0.5 size-4 text-primary" />
              <div className="min-w-0 space-y-2">
                <p className="font-medium">Saved on {saved.projectName}</p>
                <p className="break-all text-muted-foreground">{saved.url}</p>
                <p className="text-muted-foreground">
                  {saved.appUpdated
                    ? "The project address and public key were saved, and the app's connection file was updated."
                    : "The project address and public key were saved."}
                </p>
                <Button asChild size="sm">
                  <Link to="/build/$id" params={{ id: saved.projectId }}>Open project</Link>
                </Button>
              </div>
            </div>
          )}

          {supabaseProjects.isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading your Supabase projects…</p>
          ) : supabaseProjects.isError ? (
            <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
              <p role="alert" className="text-destructive">
                {supabaseProjects.error instanceof Error ? supabaseProjects.error.message : "Could not load your Supabase projects."}
              </p>
              <ConnectSupabaseLink projectId={target.id} />
            </div>
          ) : !supabaseProjects.data?.length ? (
            <EmptyState title="No Supabase projects" description="This Supabase connection has no projects it can use." />
          ) : (
            <ul className="space-y-2">
              {supabaseProjects.data.map((p) => (
                <li key={p.ref} className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.ref}{p.region ? ` · ${p.region}` : ""}</p>
                  </div>
                  <Button
                    size="sm"
                    className="shrink-0"
                    variant={saved?.ref === p.ref ? "secondary" : "default"}
                    disabled={select.isPending || saved?.ref === p.ref || Boolean(target.supabase_url && target.supabase_url.replace(/\/+$/, "") !== `https://${p.ref}.supabase.co`)}
                    onClick={() => setCandidate({ ref: p.ref, name: p.name })}
                  >
                    {select.isPending && select.variables === p.ref && <Loader2 className="size-4 animate-spin" />}
                    {saved?.ref === p.ref ? "Connected" : target.supabase_url && target.supabase_url.replace(/\/+$/, "") !== `https://${p.ref}.supabase.co` ? "Existing connection protected" : "Use this project"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <AlertDialog open={Boolean(candidate)} onOpenChange={(open) => { if (!open && !select.isPending) setCandidate(null); }}>
        <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Use {candidate?.name}?</AlertDialogTitle><AlertDialogDescription>Save this Supabase connection on {target?.name}. Its public connection settings may update the app’s existing connection file. No accounts or data are transferred or deleted. An existing different backend will not be replaced.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={select.isPending}>Cancel</AlertDialogCancel><Button disabled={select.isPending} onClick={() => { if (candidate) select.mutate(candidate.ref); }}>{select.isPending && <Loader2 className="size-4 animate-spin" />} Confirm connection</Button></AlertDialogFooter></AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
