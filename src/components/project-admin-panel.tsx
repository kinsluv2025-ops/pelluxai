import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Loader2, LogOut, Search, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteProjectAccount, listProjectAccounts, signOutAllProjectAccounts } from "@/lib/project-auth.functions";

const csvCell = (v: string | null) => {
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function ProjectAdminPanel({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const key = ["project-accounts", projectId];
  const accounts = useQuery({ queryKey: key, queryFn: () => listProjectAccounts({ data: { projectId } }) });
  const remove = useMutation({
    mutationFn: (accountId: string) => deleteProjectAccount({ data: { projectId, accountId } }),
    onSuccess: () => { toast.success("Account removed"); void qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove."),
  });
  const signOutAll = useMutation({
    mutationFn: () => signOutAllProjectAccounts({ data: { projectId } }),
    onSuccess: () => toast.success("Everyone was signed out"),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not sign out."),
  });

  const rows = accounts.data ?? [];
  const term = q.toLowerCase();
  const shown = rows.filter((r) => !term || [r.email, r.phone, r.display_name].some((v) => v?.toLowerCase().includes(term)));
  const weekAgo = Date.now() - 7 * 86400_000;
  const active = rows.filter((r) => r.last_sign_in_at && new Date(r.last_sign_in_at).getTime() > weekAgo).length;
  const newWeek = rows.filter((r) => new Date(r.created_at).getTime() > weekAgo).length;

  const exportCsv = () => {
    const lines = [["Name", "Email", "Phone", "Sign-in method", "Joined", "Last sign-in"].join(",")];
    for (const r of rows) lines.push([r.display_name, r.email, r.phone, r.provider, r.created_at, r.last_sign_in_at].map(csvCell).join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url; a.download = "project-users.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3 pt-3 text-sm">
      <p className="text-xs text-muted-foreground">People who signed up to this project's app. Only you can see this.</p>
      <div className="grid grid-cols-3 gap-2">
        {[["Users", rows.length], ["Active 7d", active], ["New 7d", newWeek]].map(([l, v]) => (
          <div key={l} className="rounded-md border border-border p-2 text-center">
            <div className="text-lg font-semibold">{v}</div>
            <div className="text-xs text-muted-foreground">{l}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-2 top-2.5 size-3.5 text-muted-foreground" />
          <Input className="pl-7" placeholder="Search users" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={!rows.length}><Download className="size-3.5" />CSV</Button>
        <Button size="sm" variant="outline" disabled={!rows.length || signOutAll.isPending}
          onClick={() => confirm("Sign out every user of this app?") && signOutAll.mutate()}>
          <LogOut className="size-3.5" />Sign out all
        </Button>
      </div>
      {accounts.isLoading && <Loader2 className="mx-auto size-4 animate-spin" />}
      {accounts.error && <p className="text-xs text-destructive">{(accounts.error as Error).message}</p>}
      {!accounts.isLoading && !shown.length && (
        <p className="flex items-center gap-2 rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
          <Users className="size-4" />No users yet. Add sign-up in the Auth tab.
        </p>
      )}
      <ul className="divide-y divide-border rounded-md border border-border">
        {shown.map((r) => (
          <li key={r.id} className="flex items-center gap-2 p-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{r.display_name || r.email || r.phone}</div>
              <div className="truncate text-xs text-muted-foreground">
                {r.email ?? r.phone} · {r.provider} · joined {new Date(r.created_at).toLocaleDateString()}
              </div>
            </div>
            <Button size="icon" variant="ghost" aria-label="Remove user" disabled={remove.isPending}
              onClick={() => confirm("Remove this user? They will be signed out.") && remove.mutate(r.id)}>
              <Trash2 className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
