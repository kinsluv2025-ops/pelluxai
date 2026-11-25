import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type Request = { id: string; domain: string; current_registrar: string; contact_email: string | null; account_id: string; status: string; offer_percent: number; created_at: string };
export function DomainTransferRequests({ call, projectId }: { call: (body: unknown) => Promise<any>; projectId: string }) {
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["transfer-requests-admin", projectId, page], queryFn: () => call({ action: "transfer_requests_admin", page }), retry: false });
  async function review(id: string, status: string) {
    if (busy) return;
    setBusy(true); setError("");
    try { await call({ action: "transfer_request_review", requestId: id, status }); await qc.invalidateQueries({ queryKey: ["transfer-requests-admin", projectId] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update request"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 border-b border-border pb-8">
    <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Transfer requests</h2><Button variant="ghost" size="icon" aria-label="Refresh transfer requests" onClick={() => void query.refetch()}><RefreshCw size={16}/></Button></div>
    <p className="text-sm text-muted-foreground">20% off the transfer fee and first-year registration for external transfers. Requests await review; no automatic charge or domain move.</p>
    {(error || query.error) && <p role="alert" className="text-sm text-destructive">{error || query.error?.message}</p>}
    {query.isPending && <p>Loading requests…</p>}
    {query.data && !query.data.requests.length && <p className="text-sm text-muted-foreground">No transfer requests yet.</p>}
    {(query.data?.requests ?? []).map((request: Request) => <div key={request.id} className="space-y-2 border-b border-border py-4">
      <h3 className="break-all font-medium">{request.domain}</h3>
      <p className="break-words text-sm text-muted-foreground">{request.current_registrar} → GetDomain · {request.contact_email || request.account_id}</p>
      <p className="text-sm text-muted-foreground">{request.offer_percent}% offer · {new Date(request.created_at).toLocaleDateString()}</p>
      <label className="flex flex-wrap items-center gap-3 text-sm">Review status<select aria-label={`Review status for ${request.domain}`} disabled={busy || request.status === "Closed"} value={request.status} className="rounded border border-border bg-background p-2" onChange={e => { if (e.target.value !== "Closed" || confirm("Close this request? Closed requests cannot be changed.")) void review(request.id, e.target.value); }}>{["New", "Under review", "Contacted", "Closed"].map(status => <option key={status}>{status}</option>)}</select></label>
    </div>)}
    {query.data?.total > 50 && <div className="flex items-center gap-3"><Button variant="outline" size="icon" aria-label="Previous request page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></Button><span className="text-sm">Page {page + 1}</span><Button variant="outline" size="icon" aria-label="Next request page" disabled={(page + 1) * 50 >= query.data.total} onClick={() => setPage(page + 1)}><ChevronRight size={16}/></Button></div>}
  </section>;
}