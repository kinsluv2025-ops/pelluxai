import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Unplug, ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { disconnectSupabase, getSupabaseOAuthStatus, openSupabaseProjectPicker } from "@/lib/supabase-oauth.functions";

export function SupabaseAccountControls({ projects = [], disabled = false }: { projects?: { id: string; name: string }[]; disabled?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const statusFn = useServerFn(getSupabaseOAuthStatus);
  const account = useQuery({ queryKey: ["supabase-oauth", "status"], queryFn: () => statusFn() });
  const disconnectFn = useServerFn(disconnectSupabase);
  const pickerFn = useServerFn(openSupabaseProjectPicker);
  const disconnect = useMutation({
    mutationFn: () => disconnectFn(),
    onSuccess: async () => {
      setConfirm(false);
      qc.removeQueries({ queryKey: ["supabase-oauth", "projects"] });
      await qc.invalidateQueries({ queryKey: ["supabase-oauth", "status"] });
      toast.success("Supabase account disconnected. Saved project connections were kept.");
    },
    onError: () => toast.error("Could not disconnect Supabase. Please try again."),
  });
  const picker = useMutation({
    mutationFn: (projectId: string) => pickerFn({ data: { projectId } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["supabase-oauth", "status"] });
      await navigate({ to: "/build/supabase", search: {} });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not open your Supabase projects."),
  });
  if (!account.data?.connected) return null;
  const busy = disabled || picker.isPending || disconnect.isPending;
  const only = projects.length === 1 ? projects[0] : undefined;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {only ? <Button size="sm" variant="outline" disabled={busy} onClick={() => picker.mutate(only.id)}><ArrowLeftRight className="size-4" /> Switch Supabase project</Button> : projects.length > 1 ? <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={busy}><ArrowLeftRight className="size-4" /> Switch Supabase project</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-72 w-64 overflow-y-auto"><DropdownMenuLabel>Which Pellux project?</DropdownMenuLabel>{projects.map((p) => <DropdownMenuItem key={p.id} onSelect={() => picker.mutate(p.id)}><span className="truncate">{p.name}</span></DropdownMenuItem>)}</DropdownMenuContent>
      </DropdownMenu> : null}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(true)}><Unplug className="size-4" /> Disconnect Supabase account</Button>
    </div>
    <p className="text-xs text-muted-foreground">Disconnecting account access keeps saved app connections and data unchanged.</p>
    <AlertDialog open={confirm} onOpenChange={(open) => { if (!disconnect.isPending) setConfirm(open); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Disconnect Supabase account?</AlertDialogTitle><AlertDialogDescription>This removes Pellux’s saved account access and cancels pending connection attempts. Your apps keep their saved database addresses and keys. No project, account or database data is deleted. Reconnect to browse Supabase projects again.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={disconnect.isPending}>Cancel</AlertDialogCancel><Button variant="destructive" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>{disconnect.isPending && <Loader2 className="size-4 animate-spin" />} Disconnect account</Button></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </div>;
}