import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

const providers: Record<string, string[]> = { namecheap: ["API_USER", "API_KEY", "CLIENT_IP", "SANDBOX", "PROXY"], godaddy: ["API_KEY", "API_SECRET", "SANDBOX"], dynadot: ["API_KEY"], porkbun: ["API_KEY", "SECRET_KEY"] };
export function DomainRegistrarSettings({ call, projectId }: { call: (body: unknown) => Promise<any>; projectId: string }) {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const query = useQuery({ queryKey: ["receiving-registrar", projectId], queryFn: async () => {
    const [config, keys] = await Promise.all([call({ action: "transfer_settings" }), call({ action: "registrar_status" })]);
    return { config, keys };
  }, retry: false });
  const registrar = selected ?? query.data?.config.settings.receivingRegistrar ?? "";
  async function perform(action: string) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (action === "save") {
        if (registrar && Object.keys(fields).length) await call({ action: "registrar_save", registrar, fields });
        await call({ action: "transfer_settings_save", settings: { receivingRegistrar: registrar || null } });
        setFields({});
        await qc.invalidateQueries({ queryKey: ["receiving-registrar", projectId] });
        setMessage("Receiving settings saved. Automated transfers remain inactive.");
      } else {
        const result = await call({ action, registrar });
        setMessage(result.message + (result.ok ? " — account access only; transfers remain inactive." : ""));
      }
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save receiving settings"); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 border-b border-border pb-8">
    <h2 className="text-lg font-semibold">Plans &amp; Transfer Settings</h2>
    <p className="text-sm text-muted-foreground">Customers can come from any registrar that supports their extension. GetDomain needs a receiving registrar or reseller account; transfer eligibility and fees apply.</p>
    {query.error && <p role="alert" className="text-destructive">{query.error.message}</p>}
    {query.isPending ? <p>Loading receiving settings…</p> : query.data && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void perform("save"); }}>
      <div className="space-y-2"><Label htmlFor="receiving-registrar">GetDomain receiving service</Label><select id="receiving-registrar" className="w-full rounded border border-border bg-background p-2" value={registrar} disabled={busy} onChange={e => { setSelected(e.target.value); setFields({}); }}><option value="">Not configured</option><option value="namecheap">Namecheap</option><option value="godaddy">GoDaddy</option><option value="dynadot">Dynadot</option><option value="porkbun">Porkbun</option></select></div>
      <div className="grid gap-4 sm:grid-cols-2">{(providers[registrar] ?? []).map(name => <div key={name} className="space-y-2"><Label htmlFor={`receiving-${name}`}>{name.replaceAll("_", " ")}</Label>{name === "SANDBOX" ? <input id={`receiving-${name}`} type="checkbox" disabled={busy} checked={(fields[name] ?? query.data?.keys.registrars[registrar]?.[name]) === "true"} onChange={e => setFields({ ...fields, [name]: String(e.target.checked) })}/> : <Input id={`receiving-${name}`} type="password" autoComplete="off" maxLength={500} disabled={busy} value={fields[name] ?? ""} placeholder={query.data?.keys.registrars[registrar]?.[name] ? "Saved — leave blank to keep" : "Not configured"} onChange={e => setFields({ ...fields, [name]: e.target.value })}/>}</div>)}</div>
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save receiving service"}</Button><Button type="button" variant="outline" disabled={busy || !registrar} onClick={() => void perform("registrar_test")}>Test saved connection</Button></div>
    </form>}
    <p role="status" className="text-sm text-muted-foreground">{message || "Setup only — automated inbound transfers and outbound authorization are not active. No domain is moved or charged here."}</p>
  </section>;
}