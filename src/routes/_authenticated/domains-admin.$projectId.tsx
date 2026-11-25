import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Save, X, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DomainRegistrarSettings } from "@/components/domain-registrar-settings";
import { DomainTransferRequests } from "@/components/domain-transfer-requests";

type Listing = { id?: string | undefined; name: string; price_cents: number; renewal_price_cents: number | null; category: string; description: string; status: string; is_demo: boolean };
const empty: Listing = { name: "", price_cents: 99, renewal_price_cents: null, category: "Business", description: "", status: "Available", is_demo: false };
export const Route = createFileRoute("/_authenticated/domains-admin/$projectId")({
  head: () => ({ meta: [
    { title: "Manage Pellux Domains — Marketplace Admin" },
    { name: "description", content: "Manage your Pellux Domains listings, buyer orders and offers." },
    { property: "og:title", content: "Manage Pellux Domains — Marketplace Admin" },
    { property: "og:description", content: "Manage your domain marketplace securely." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }), component: DomainAdmin,
});
function DomainAdmin() {
  const { projectId } = Route.useParams();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Listing | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function call(body: unknown) {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Sign in first");
    const response = await fetch(`/api/public/domains/${projectId}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  const query = useQuery({ queryKey: ["domain-admin", projectId], queryFn: () => call({ action: "admin" }), retry: false });
  async function mutate(body: unknown) {
    setBusy(true); setError("");
    try { await call(body); setDraft(null); await qc.invalidateQueries({ queryKey: ["domain-admin", projectId] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not save"); }
    finally { setBusy(false); }
  }
  const listings: Listing[] = query.data?.listings ?? [];
  return <main className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
    <div className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-semibold">Pellux Domains</h1><p className="mt-2 text-sm text-muted-foreground">Marketplace management</p></div><Button onClick={() => setDraft({ ...empty })}><Plus size={16}/>Add domain</Button></div>
    {(error || query.error) && <p role="alert" className="text-sm text-destructive">{error || query.error?.message}</p>}
    <div className="border-y border-border py-4 text-sm text-muted-foreground">Only list domains you own and can transfer. Sample listings never accept payments. Purchased domains require a registrar transfer; payment does not transfer ownership automatically.</div>
    <DomainRegistrarSettings call={call} projectId={projectId}/>
    <DomainTransferRequests call={call} projectId={projectId}/>
    {draft && <form className="space-y-4 border-b border-border pb-8" onSubmit={e => { e.preventDefault(); void mutate({ action: "save", listing: draft }); }}>
      <div className="flex justify-between"><h2 className="font-semibold">{draft.id ? "Edit domain" : "New domain"}</h2><Button type="button" variant="ghost" size="icon" aria-label="Cancel editing" onClick={()=>setDraft(null)}><X size={18}/></Button></div>
      <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="domain-name">Domain name</Label><Input id="domain-name" placeholder="yourdomain.com" required value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></div><div><Label htmlFor="domain-price">Price (USD)</Label><Input id="domain-price" type="number" min="0.99" max="1000000" step="0.01" required value={draft.price_cents/100} onChange={e=>setDraft({...draft,price_cents:Math.round(Number(e.target.value)*100)})}/></div></div>
      <div className="flex items-center gap-3"><Switch id="annual-billing" checked={draft.renewal_price_cents !== null} onCheckedChange={checked => setDraft({ ...draft, renewal_price_cents: checked ? Math.max(1900, draft.price_cents) : null })}/><Label htmlFor="annual-billing">Automatic annual billing</Label></div>
      {draft.renewal_price_cents !== null && <div className="space-y-3">
        <div><Label htmlFor="renewal-price">Renewal price per year (USD)</Label><Input id="renewal-price" type="number" min={Math.max(0.99, draft.price_cents / 100)} max="1000000" step="0.01" required value={draft.renewal_price_cents / 100} onChange={e => setDraft({ ...draft, renewal_price_cents: Math.round(Number(e.target.value) * 100) })}/></div>
        <p className="text-sm text-muted-foreground">${(draft.price_cents / 100).toFixed(2)} first year · ${(draft.renewal_price_cents / 100).toFixed(2)}/year thereafter until canceled.</p>
        <p className="text-sm text-muted-foreground">Stripe collects the annual payment; you must separately renew the domain with your registrar. Keep the domain under your management. Existing subscriptions keep their agreed prices.</p>
      </div>}
      <div><Label htmlFor="domain-description">Description</Label><Textarea id="domain-description" maxLength={2000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></div>
      <div className="flex flex-wrap gap-5"><label className="space-x-2 text-sm">Category <select className="rounded border border-border bg-background p-2" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})}>{["Business","Technology","AI","Creative","Lifestyle","Finance"].map(x=><option key={x}>{x}</option>)}</select></label><label className="space-x-2 text-sm">Status <select className="rounded border border-border bg-background p-2" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option>Available</option><option>Sold</option></select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_demo} onChange={e=>setDraft({...draft,is_demo:e.target.checked})}/>Sample listing (no payments)</label></div>
      <Button disabled={busy} type="submit"><Save size={16}/>{busy?"Saving…":"Save domain"}</Button>
    </form>}
    <section><h2 className="mb-4 text-lg font-semibold">Domains <span className="text-muted-foreground">({listings.length})</span></h2>{query.isPending&&<p>Loading domains…</p>}{listings.map(d=><div key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4"><div className="min-w-0"><h3 className="break-all font-medium">{d.name}</h3><p className="mt-1 text-xs text-muted-foreground">${(d.price_cents/100).toLocaleString()}{d.renewal_price_cents !== null ? ` first year · $${(d.renewal_price_cents/100).toFixed(2)}/year renewal` : ""} · {d.status} · {d.is_demo?"Sample":"Real listing"}</p></div><div className="flex gap-1"><Button variant="ghost" size="icon" aria-label={`Edit ${d.name}`} onClick={()=>setDraft({...d,renewal_price_cents:d.renewal_price_cents ?? null})}><Pencil size={16}/></Button><Button variant="ghost" size="icon" disabled={busy||d.status==='Sold'} aria-label={`Delete ${d.name}`} onClick={()=>{if(confirm(`Delete ${d.name}?`))void mutate({action:"delete",id:d.id})}}><Trash2 size={16}/></Button></div></div>)}</section>
    <section><h2 className="mb-4 text-lg font-semibold">Buyer orders</h2>{!query.data?.orders?.length&&<p className="text-sm text-muted-foreground">No orders yet.</p>}{query.data?.orders?.map((o:any)=><div key={o.id} className="border-b border-border py-4 text-sm"><b>{o.domain_order_items?.map((i:any)=>i.name).join(', ')}</b><p className="mt-2 text-muted-foreground">${o.total_cents/100} · {o.status} · {o.transfer_status}</p>{o.stripe_subscription_id && <div className="mt-3 space-y-2"><p className="text-muted-foreground">Annual billing: {o.subscription_status}{o.current_period_end ? ` · ${o.cancel_at_period_end ? "Ends" : "Next billing"} ${new Date(o.current_period_end).toLocaleDateString()}` : ""}{o.cancel_at_period_end ? " · Renewal canceled" : ""}</p>{!o.cancel_at_period_end && o.subscription_status !== "canceled" && <Button variant="outline" size="sm" disabled={busy} onClick={() => { if (confirm("Stop future annual charges at the end of the paid year? This does not renew or cancel the domain at its registrar.")) void mutate({ action: "cancel_renewal", orderId: o.id }); }}>Cancel annual renewal</Button>}</div>}</div>)}</section>
    <section><h2 className="mb-4 text-lg font-semibold">Offers</h2>{!query.data?.offers?.length&&<p className="text-sm text-muted-foreground">No offers yet.</p>}{query.data?.offers?.map((o:any)=><div key={o.id} className="border-b border-border py-4 text-sm"><b>{listings.find(d=>d.id===o.listing_id)?.name} · ${o.amount_cents/100}</b><p className="mt-2 whitespace-pre-wrap text-muted-foreground">{o.message}</p></div>)}</section>
  </main>;
}