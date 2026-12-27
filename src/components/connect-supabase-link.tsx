import { useCallback, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Database, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { prepareSupabaseConnect } from "@/lib/supabase-oauth.functions";
import { SupabaseAccountControls } from "@/components/supabase-account-controls";

/** Confirms the signed-in account for the connect address, then goes there. */
export function useConnectSupabase() {
  const prepare = useServerFn(prepareSupabaseConnect);
  const [busy, setBusy] = useState(false);
  const start = useCallback(async (projectId: string, hop = false) => {
    setBusy(true);
    try {
      await prepare();
      window.location.assign(`/api/supabase/connect?from=build&project=${encodeURIComponent(projectId)}${hop ? "&hop=1" : ""}`);
    } catch (e) {
      setBusy(false);
      toast.error(e instanceof Error ? e.message : "Could not start the Supabase connection.");
    }
  }, [prepare]);
  return { start, busy };
}

const linkFor = (projectId: string) => `/api/supabase/connect?project=${encodeURIComponent(projectId)}`;

/** Connect Supabase for one project. */
export function ConnectSupabaseLink({ projectId, variant = "outline" }: { projectId: string; variant?: "outline" | "default" }) {
  const { start, busy } = useConnectSupabase();
  return (
    <Button asChild size="sm" variant={variant} className="shrink-0">
      <a
        href={linkFor(projectId)}
        aria-busy={busy}
        onClick={(e) => {
          e.preventDefault();
          if (!busy) void start(projectId);
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" />}
        Connect Supabase
      </a>
    </Button>
  );
}

/** Connect Supabase on the Projects page: one project starts straight away, several are offered in a menu. */
export function ConnectSupabaseMenu({ projects, loading }: { projects: { id: string; name: string }[]; loading: boolean }) {
  return <div className="max-w-sm space-y-2"><ConnectSupabaseProjectMenu projects={projects} loading={loading} /><SupabaseAccountControls projects={projects} disabled={loading} /></div>;
}

function ConnectSupabaseProjectMenu({ projects, loading }: { projects: { id: string; name: string }[]; loading: boolean }) {
  const { start, busy } = useConnectSupabase();
  const only = projects.length === 1 ? projects[0] : undefined;
  if (only) return <ConnectSupabaseLink projectId={only.id} />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className="shrink-0" disabled={busy || loading}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" />}
          Connect Supabase
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 w-64 overflow-y-auto">
        <DropdownMenuLabel>{projects.length ? "Connect to which project?" : "Create a project first"}</DropdownMenuLabel>
        {projects.map((p) => (
          <DropdownMenuItem key={p.id} asChild>
            <a
              href={linkFor(p.id)}
              onClick={(e) => {
                e.preventDefault();
                void start(p.id);
              }}
            >
              <span className="truncate">{p.name}</span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
