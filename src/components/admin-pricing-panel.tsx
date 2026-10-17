import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminGetPricing, adminSetPricing } from "@/lib/admin.functions";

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
      {p.packs.map((pack, i) => (
        <div key={pack.id} className="grid grid-cols-3 gap-2">
          <Input
            aria-label="Pack name"
            value={pack.name}
            onChange={(e) => {
              const packs = [...p.packs];
              packs[i] = { ...pack, name: e.target.value };
              setP({ ...p, packs });
            }}
          />
          <Input
            aria-label="Credits"
            type="number"
            value={pack.credits}
            onChange={(e) => {
              const packs = [...p.packs];
              packs[i] = { ...pack, credits: Number(e.target.value) };
              setP({ ...p, packs });
            }}
          />
          <Input
            aria-label="Price USD"
            type="number"
            step="0.01"
            defaultValue={toUsd(pack.amountCents)}
            onChange={(e) => {
              const packs = [...p.packs];
              packs[i] = { ...pack, amountCents: toCents(e.target.value) };
              setP({ ...p, packs });
            }}
          />
        </div>
      ))}
      <p className="text-xs text-muted-foreground">Name · Credits · Price ($)</p>

      <h3 className="pt-2 text-sm font-semibold">Developer live voice & video</h3>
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
      <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(p)}>
        {save.isPending ? "Saving…" : "Save prices"}
      </Button>
    </section>
  );
}
