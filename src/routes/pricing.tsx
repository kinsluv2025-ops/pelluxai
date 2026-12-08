import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { getPublicPricing } from "@/lib/public-pricing.functions";

const pricingQuery = queryOptions({ queryKey: ["public-pricing"], queryFn: () => getPublicPricing() });

const usd = (c: number) => `$${(c / 100).toFixed(c % 100 === 0 ? 0 : 2)}`;

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing — Pellux AI" },
      { name: "description", content: "Simple credit packs from $2.99, 15 free credits every day, and live voice & video for developers." },
      { property: "og:title", content: "Pricing — Pellux AI" },
      { property: "og:description", content: "Credit packs from $2.99, free daily credits, and developer live voice & video plans." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(pricingQuery),
  component: PricingPage,
});

function PricingPage() {
  const { data } = useSuspenseQuery(pricingQuery);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link to="/"><BrandLogo /></Link>
        <Button asChild size="sm">
          <Link to="/auth" search={{ mode: "signin" }}>Get started free</Link>
        </Button>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-20">
        <section className="py-12 text-center">
          <h1 className="text-4xl font-bold tracking-tight md:text-5xl">Simple, fair pricing</h1>
          <p className="mx-auto mt-4 max-w-xl text-muted-foreground">
            Every account gets <strong className="text-foreground">{data.dailyFreeCredits} free credits every day</strong>. Buy more only when you need them. Chat costs {data.creditCosts.chat} credit{data.creditCosts.chat === 1 ? "" : "s"}, images {data.creditCosts.image}, videos {data.creditCosts.video}.
          </p>
        </section>

        <h2 className="mb-4 text-xl font-semibold">Credit packs</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.packs.map((p, i) => (
            <div key={p.id} className={`rounded-2xl border p-6 ${i === 1 ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
              <p className="text-sm text-muted-foreground">{p.name}</p>
              <p className="mt-2 text-3xl font-bold">{usd(p.amountCents)}</p>
              <p className="mt-1 text-sm">{p.credits.toLocaleString()} credits</p>
              <Button asChild className="mt-6 w-full" variant={i === 1 ? "default" : "outline"}>
                <Link to="/auth" search={{ mode: "signin" }}>Buy {p.name}</Link>
              </Button>
            </div>
          ))}
        </div>

        <h2 className="mb-4 mt-14 text-xl font-semibold">Developers: Live Voice & Video</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {[
            { label: "Monthly", price: `${usd(data.devMonthCents)}/month`, note: `${data.trialDays}-day free trial` },
            { label: "Yearly", price: `${usd(data.devYearCents)}/year`, note: `Save ${usd(data.devMonthCents * 12 - data.devYearCents)} a year` },
          ].map((plan) => (
            <div key={plan.label} className="rounded-2xl border border-border bg-card p-6">
              <p className="text-sm text-muted-foreground">{plan.label}</p>
              <p className="mt-2 text-3xl font-bold">{plan.price}</p>
              <p className="mt-1 text-sm text-primary">{plan.note}</p>
              <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
                {["One API key for chat, images and live calls", "Voice & video rooms, screen share, in-call chat", "Cancel anytime"].map((f) => (
                  <li key={f} className="flex gap-2"><Check className="size-4 text-primary" /> {f}</li>
                ))}
              </ul>
              <Button asChild className="mt-6 w-full">
                <Link to="/auth" search={{ mode: "signin" }}>Start free trial</Link>
              </Button>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
