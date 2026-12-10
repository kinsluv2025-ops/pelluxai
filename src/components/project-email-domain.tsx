import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getEmailDomain, setEmailDomain, verifyEmailDomain } from "@/lib/project-email-domain.functions";

/** Owner card: add a sending domain, copy its records, and check verification. */
export function ProjectEmailDomain({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const key = ["email-domain", projectId];
  const get = useServerFn(getEmailDomain), set = useServerFn(setEmailDomain), verify = useServerFn(verifyEmailDomain);
  const q = useQuery({ queryKey: key, queryFn: () => get({ data: { projectId } }) });
  const [draft, setDraft] = useState("");
  const done = (s: any) => { qc.setQueryData(key, s); if (s.error) toast.error(s.error); };
  const save = useMutation({ mutationFn: (domain: string) => set({ data: { projectId, domain } }), onSuccess: done, onError: (e: Error) => toast.error(e.message) });
  const check = useMutation({ mutationFn: () => verify({ data: { projectId } }), onSuccess: (s: any) => { done(s); toast[s.verified ? "success" : "message"](s.verified ? "Domain verified — emails now send from it" : "Not verified yet. DNS changes can take a while."); }, onError: (e: Error) => toast.error(e.message) });
  const s: any = q.data;
  return (
    <div className="space-y-3 rounded-md border border-border p-3" data-testid="email-domain">
      <p className="font-medium">Your own sending domain</p>
      {!s?.domain ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) save.mutate(draft.trim()); }}>
          <Input aria-label="Sending domain" placeholder="myapp.com" value={draft} onChange={(e) => setDraft(e.target.value)} className="min-w-0" />
          <Button type="submit" size="sm" disabled={save.isPending}>Add</Button>
        </form>
      ) : (
        <>
          <p className="break-all">noreply@{s.domain} — <span className={s.verified ? "text-emerald-500" : "text-amber-500"}>{s.verified ? "Verified" : "Waiting for verification"}</span></p>
          {!s.verified && s.records?.length > 0 && <p className="text-xs text-muted-foreground">Add these records where you manage your domain's DNS, then press Check.</p>}
          <ul className="space-y-2">
            {(s.records ?? []).map((r: any, i: number) => (
              <li key={i} className="space-y-1 rounded-md bg-muted/50 p-2 text-xs">
                <p><b>{r.type}</b> {r.name}{r.priority != null ? ` (priority ${r.priority})` : ""} · {r.status}</p>
                <button type="button" className="block w-full break-all text-left font-mono text-muted-foreground" onClick={() => { void navigator.clipboard.writeText(r.value); toast.success("Copied"); }}>{r.value}</button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => check.mutate()} disabled={check.isPending}>{check.isPending ? "Checking…" : "Check"}</Button>
            <Button size="sm" variant="outline" onClick={() => save.mutate("")} disabled={save.isPending}>Remove</Button>
          </div>
        </>
      )}
      <p className="text-xs text-muted-foreground">Until it's verified, emails keep coming from noreply@pelluxai.com.</p>
    </div>
  );
}
