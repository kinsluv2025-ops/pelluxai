import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminGetPricing, adminSetPricing } from "@/lib/admin.functions";
import { StripeBuyButton } from "@/components/stripe-buy-button";

type Pricing = Awaited<ReturnType<typeof adminGetPricing>>;
const toUsd = (c: number) => (c / 100).toFixed(2);
const toCents = (v: string) => Math.round(Number(v) * 100);

/** Lets admins change credit pack prices and the developer live plan. */
export function AdminPricingPanel() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "pricing"], queryFn: () => adminGetPricing() });
  const [p, setP] = useState<Pricing | null>(null);
  useEffect(() => {
    if (q.data) setP(q.data);
  }, [q.data]);

  const save = useMutation({
    mutationFn: (data: Pricing) => adminSetPricing({ data }),
    onSuccess: async () => {
      toast.success("Prices saved");
      await qc.invalidateQueries({ queryKey: ["admin", "pricing"] });
      await qc.invalidateQueries({ queryKey: ["credit-packs"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save prices."),
  });

  if (!p) return <p className="text-sm text-muted-foreground">Loading prices…</p>;

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <h2 className="text-sm font-semibold">Pricing</h2>
        <p className="text-xs text-muted-foreground">
          The first pack is the cheapest first payment for new users and developers. Prices are in USD.
        </p>
      </div>
      {p.packs.map((pack, i) => {
        const update = (patch: Partial<typeof pack>) => {
          const packs = [...p.packs];
          packs[i] = { ...pack, ...patch };
          setP({ ...p, packs });
        };
        return (
          <div key={pack.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs">
                Name
                <Input value={pack.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <label className="text-xs">
                Credits
                <Input type="number" value={pack.credits}
                  onChange={(e) => update({ credits: Number(e.target.value) })} />
              </label>
              <label className="text-xs">
                Price ($)
                <Input type="number" step="0.01" defaultValue={toUsd(pack.amountCents)}
                  onChange={(e) => update({ amountCents: toCents(e.target.value) })} />
              </label>
            </div>
            <ButtonIdField value={pack.buttonId ?? ""} onChange={(v) => update({ buttonId: v })} />
          </div>
        );
      })}

      <h3 className="pt-2 text-sm font-semibold">Credit charges</h3>
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border p-3 sm:grid-cols-5">
        <label className="text-xs">
          Free per day
          <Input type="number" min={0} value={p.dailyFreeCredits}
            onChange={(e) => setP({ ...p, dailyFreeCredits: Number(e.target.value) })} />
        </label>
        {(["chat", "image", "video", "sandbox"] as const).map((k) => (
          <label key={k} className="text-xs">
            {{ chat: "Chat message", image: "Image", video: "Video", sandbox: "Code run" }[k]}
            <Input type="number" min={0} value={p.creditCosts[k]}
              onChange={(e) => setP({ ...p, creditCosts: { ...p.creditCosts, [k]: Number(e.target.value) } })} />
          </label>
        ))}
      </div>

      <h3 className="pt-2 text-sm font-semibold">Developer live voice & video</h3>
      <div className="space-y-2 rounded-lg border border-border p-3">
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs">
            Monthly ($)
            <Input type="number" step="0.01" defaultValue={toUsd(p.devMonthCents)}
              onChange={(e) => setP({ ...p, devMonthCents: toCents(e.target.value) })} />
          </label>
          <label className="text-xs">
            Yearly ($)
            <Input type="number" step="0.01" defaultValue={toUsd(p.devYearCents)}
              onChange={(e) => setP({ ...p, devYearCents: toCents(e.target.value) })} />
          </label>
          <label className="text-xs">
            Free trial days
            <Input type="number" value={p.trialDays}
              onChange={(e) => setP({ ...p, trialDays: Number(e.target.value) })} />
          </label>
        </div>
        <ButtonIdField value={p.devButtonId ?? ""} onChange={(v) => setP({ ...p, devButtonId: v })} />
      </div>
      <p className="text-xs text-muted-foreground">
        Make each buy button in Stripe with the same price as here, so payments add the right credits.
        Leave the button ID empty to hide that button.
      </p>
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(p)}>
        {save.isPending ? "Saving…" : "Save prices"}
      </Button>
    </section>
  );
}

/** Stripe buy button ID with a live preview and a restart (reload) action. */
function ButtonIdField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [show, setShow] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [uid, setUid] = useState<string | undefined>();
  useEffect(() => {
    void import("@/integrations/supabase/client").then(({ supabase }) =>
      supabase.auth.getUser().then(({ data }) => setUid(data.user?.id)),
    );
  }, []);
  const valid = /^buy_btn_[A-Za-z0-9]+$/.test(value);
  return (
    <div className="space-y-2">
      <label className="text-xs">
        Stripe buy button ID
        <Input placeholder="buy_btn_…" value={value} onChange={(e) => onChange(e.target.value.trim())} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!valid} onClick={() => setShow((s) => !s)}>
          {show ? "Hide button" : "Show button"}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!valid}
          onClick={() => { setShow(true); setNonce((n) => n + 1); }}>
          Restart button
        </Button>
        {value && <Button type="button" size="sm" variant="ghost" onClick={() => onChange("")}>Remove</Button>}
      </div>
      {value && !valid && <p className="text-xs text-destructive">Must start with buy_btn_</p>}
      {show && valid && <StripeBuyButton key={`${value}-${nonce}-${uid ?? ""}`} buttonId={value} userId={uid} />}
    </div>
  );
}
