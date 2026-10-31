import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ExternalLink, Search, Store } from "lucide-react";

import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPrice, listMarketplace, MARKETPLACE_CATEGORIES } from "@/lib/marketplace.functions";

const marketQuery = queryOptions({ queryKey: ["marketplace"], queryFn: () => listMarketplace() });
type Item = Awaited<ReturnType<typeof listMarketplace>>[number];

export const Route = createFileRoute("/marketplace")({
  head: () => ({
    meta: [
      { title: "Marketplace — Pellux AI" },
      { name: "description", content: "Discover apps, bots and tools built and published by the Pellux AI community." },
      { property: "og:title", content: "Pellux AI Marketplace" },
      { property: "og:description", content: "Browse community-built apps, trading bots and AI tools made with Pellux AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(marketQuery),
  component: MarketplacePage,
});

function MarketplacePage() {
  const { data } = useSuspenseQuery(marketQuery);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [open, setOpen] = useState<Item | null>(null);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.filter(
      (p) =>
        (!cat || p.category === cat) &&
        (!s || [p.name, p.description ?? "", ...p.tags].join(" ").toLowerCase().includes(s)),
    );
  }, [data, q, cat]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link to="/"><BrandLogo /></Link>
        <Button asChild size="sm"><Link to="/projects">Publish yours</Link></Button>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16">
        <section className="py-8 text-center">
          <h1 className="flex items-center justify-center gap-2 text-3xl font-bold md:text-4xl">
            <Store className="size-7 text-primary" /> Marketplace
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
            Apps, bots and tools built by the Pellux AI community. Open any of them live.
          </p>
          <div className="relative mx-auto mt-6 max-w-md">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search projects or tags" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {[null, ...MARKETPLACE_CATEGORIES].map((c) => (
              <Button key={c ?? "all"} size="sm" variant={cat === c ? "default" : "outline"} onClick={() => setCat(c)}>
                {c ?? "All"}
              </Button>
            ))}
          </div>
        </section>

        {items.length === 0 ? (
          <p className="py-16 text-center text-muted-foreground">
            No projects yet. Publish a project and turn on “Show in Marketplace” in its Settings.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setOpen(p)}
                className="overflow-hidden rounded-xl border border-border bg-card text-left transition hover:border-primary"
              >
                <div className="aspect-[1200/630] bg-muted">
                  {p.bannerUrl && <img src={p.bannerUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="flex gap-3 p-4">
                  <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {(p.iconUrl ?? p.logoUrl) && <img src={(p.iconUrl ?? p.logoUrl)!} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    {p.category && <p className="text-xs text-primary">{p.category}</p>}
                    {formatPrice(p.priceCents, p.currency) && (
                      <p className="text-sm font-semibold">{formatPrice(p.priceCents, p.currency)}</p>
                    )}
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.description}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          {open && (
            <>
              {open.bannerUrl && <img src={open.bannerUrl} alt="" className="-mx-6 -mt-6 mb-2 w-[calc(100%+3rem)] max-w-none" />}
              <DialogHeader>
                <div className="flex items-center gap-3">
                  {open.logoUrl ? (
                    <img src={open.logoUrl} alt={open.name} className="h-10 max-w-40 object-contain" />
                  ) : null}
                  <DialogTitle>{open.name}</DialogTitle>
                </div>
              </DialogHeader>
              {open.category && <p className="text-xs text-primary">{open.category}</p>}
              {open.description && <p className="text-sm text-muted-foreground">{open.description}</p>}
              {open.content && <div className="whitespace-pre-wrap text-sm">{open.content}</div>}
              {open.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {open.tags.map((t) => (
                    <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-xs">#{t}</span>
                  ))}
                </div>
              )}
              {formatPrice(open.priceCents, open.currency) && (
                <div className="rounded-md border border-border p-3 text-sm">
                  <p className="text-lg font-semibold text-primary">{formatPrice(open.priceCents, open.currency)}</p>
                  <p className="text-xs text-muted-foreground">
                    Only the owner can access the project code. Contact them to agree a deal; they transfer the project to your Pellux account.
                  </p>
                  {open.contact && <p className="mt-2 break-words font-medium">Contact: {open.contact}</p>}
                </div>
              )}
              {open.slug && (
                <Button asChild>
                  <a href={`/p/${open.slug}`} target="_blank" rel="noreferrer">
                    Open app <ExternalLink className="ml-1 size-4" />
                  </a>
                </Button>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
