import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { adminDomainHealth, adminGetCloudflare, adminSetCloudflare } from "@/lib/admin.functions";

/** Cloudflare for SaaS: token is write-only; shows live zone and fallback-origin status. */
export function AdminCloudflarePanel() {
  const qc = useQueryClient();
  const get = useServerFn(adminGetCloudflare);
  const set = useServerFn(adminSetCloudflare);
  const status = useQuery({ queryKey: ["admin", "cloudflare"], queryFn: () => get() });
  const [token, setToken] = useState("");
  const [zoneId, setZoneId] = useState("");
  const save = useMutation({
    mutationFn: (d: { token?: string; zoneId?: string; clear?: boolean }) => set({ data: d }),
    onSuccess: async (_r, d) => {
      toast.success(d.clear ? "Cloudflare removed" : "Cloudflare connected");
      setToken("");
      await qc.invalidateQueries({ queryKey: ["admin", "cloudflare"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });
  const s = status.data;
  const fallbackActive = s?.configured && s.fallback?.status === "active";

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">Cloudflare custom domains (Cloudflare for SaaS)</h2>
      <div className="grid gap-2 rounded-xl border border-border bg-card p-4 text-xs">
        {status.isLoading ? <p className="text-muted-foreground">Checking Cloudflare…</p> : s?.configured ? (
          <>
            <p>Token: <code>{s.tokenPreview}</code> · Zone ID: <code className="break-all">{s.zoneId}</code></p>
            <p>Zone: {s.zone ? `${s.zone.name} (${s.zone.status})` : <span className="text-destructive">{s.zoneError}</span>}</p>
            <p>
              Fallback origin: {s.fallback ? `${s.fallback.origin || "not set"} — ${s.fallback.status}` : <span className="text-destructive">{s.fallbackError}</span>}
            </p>
            {fallbackActive ? (
              <p className="text-emerald-600">Ready: customer domains are added to Cloudflare automatically when saved.</p>
            ) : (
              <div className="space-y-1 text-amber-600">
                <p>
                  Not ready: in Cloudflare → SSL/TLS → Custom Hostnames, enter <code>fallback.pelluxai.com</code> as the Fallback Origin.
                </p>
                <p>
                  That record must be proxied (orange cloud) and must point at a real server. Cloudflare refuses records that point at
                  its own edge address, so a fallback origin can stay inactive until the record is fixed.
                </p>
                <p>No customer domains are created until it is active.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => status.refetch()} disabled={status.isFetching}>Recheck</Button>
              <Button size="sm" variant="destructive" disabled={save.isPending} onClick={() => { if (window.confirm("Remove the Cloudflare token? Existing customer domains stay on Cloudflare, but new ones won't be added.")) save.mutate({ clear: true }); }}>Remove</Button>
            </div>
          </>
        ) : <p className="text-muted-foreground">Not connected. Token needs Zone → Zone → Read and Zone → SSL and Certificates → Edit for the pelluxai.com zone.</p>}
      </div>
      <form className="grid gap-2 rounded-xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ token, zoneId }); }}>
        <p className="text-xs text-muted-foreground">Saving checks the token against the zone first. The token is never shown again.</p>
        <Input type="password" autoComplete="off" placeholder="Cloudflare API token" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Cloudflare API token" />
        <Input placeholder="Zone ID (32 characters)" value={zoneId} onChange={(e) => setZoneId(e.target.value.trim())} aria-label="Cloudflare Zone ID" />
        <div><Button type="submit" size="sm" disabled={token.trim().length < 20 || !/^[a-f0-9]{32}$/.test(zoneId) || save.isPending}>{s?.configured ? "Update" : "Save"}</Button></div>
      </form>
      <DomainHealth />
    </section>
  );
}

const LEVEL = { ok: "text-primary", warn: "text-muted-foreground", fail: "text-destructive" } as const;

function DomainHealth() {
  const run = useServerFn(adminDomainHealth);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const q = useMutation({ mutationFn: () => run({ data: { emailAlerts } }) });
  return (
    <div className="grid gap-2 rounded-xl border border-border bg-card p-4 text-xs">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-semibold">Domain health</h3>
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => q.mutate()} disabled={q.isPending}>
          {q.isPending ? "Checking…" : "Run health check"}
        </Button>
      </div>
      <label className="flex items-center gap-2">
        <Checkbox checked={emailAlerts} onCheckedChange={(value) => setEmailAlerts(value === true)} disabled={q.isPending} />
        Email failures to my verified account
      </label>
      {q.error && <p className="text-destructive">{q.error instanceof Error ? q.error.message : "Check failed"}</p>}
      {q.data?.results.map((r) => (
        <div key={r.host} className="space-y-1">
          <p className="font-medium">{r.host}</p>
          {r.checks.map((c) => (
            <p key={c.name} className="break-words"><span className={LEVEL[c.level]}>{c.level === "ok" ? "✓" : c.level === "warn" ? "!" : "✕"} {c.name}</span> — {c.detail}</p>
          ))}
        </div>
      ))}
      {q.data && <p className="text-muted-foreground">Checked {new Date(q.data.checkedAt).toLocaleString()}</p>}
      {q.data?.alerts.map((alert) => (
        <p key={alert.host} className={alert.status === "sent" ? "text-muted-foreground" : "text-destructive"}>
          {alert.host}: {alert.status === "sent" ? "Email alert accepted for sending." : alert.status === "suppressed" ? "Email blocked by recipient suppression." : alert.status === "not_configured" ? "Email not sent: reconnect the email sender." : "Email could not be sent; health results are available above."}
        </p>
      ))}
    </div>
  );
}
