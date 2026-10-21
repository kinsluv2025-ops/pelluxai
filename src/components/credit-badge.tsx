import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Zap, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getMyCredits, startCheckout, PACKS, getCreditPacks } from "@/lib/credits.functions";
import { cn } from "@/lib/utils";
import { StripeBuyButton } from "@/components/stripe-buy-button";

/** Shows the balance and opens the top-up packs. */
export function CreditBadge({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const credits = useQuery({
    queryKey: ["credits"],
    queryFn: () => getMyCredits(),
    refetchInterval: 60_000,
  });

  const packs = useQuery({ queryKey: ["credit-packs"], queryFn: () => getCreditPacks() });
  const buy = useMutation({
    mutationFn: (packId: string) =>
      startCheckout({ data: { packId, returnUrl: window.location.origin } }),
    onSuccess: (result) => {
      if (result.ok && result.url) {
        window.location.href = result.url;
        return;
      }
      toast.error(result.ok ? "Could not open the payment page." : result.error);
    },
    onError: () => toast.error("Could not start the payment. Please try again."),
  });

  const total = credits.data?.total ?? 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent",
          total === 0 && "border-destructive/50 text-destructive",
          className,
        )}
        aria-label="Credits"
      >
        <Zap className="size-3.5" aria-hidden />
        {credits.isLoading ? "—" : total}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Your credits</DialogTitle>
            <DialogDescription>
              You get {credits.data?.dailyAllowance ?? 15} free credits every day. Buy more any time.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Free today" value={credits.data?.daily ?? 0} />
            <Stat label="Bought" value={credits.data?.purchased ?? 0} />
          </div>

          <div className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
            <p className="mb-1 font-medium text-foreground">What things cost</p>
            <p>1 chat message = 1 credit</p>
            <p>1 picture made or edited = 8 credits</p>
            <p>1 code run = 3 credits</p>
            <p>1 video = 60 credits (bought credits only)</p>
          </div>

          <div className="space-y-2">
            {(packs.data ?? PACKS).map((pack) => (
              <div
                key={pack.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {pack.name} — {pack.credits.toLocaleString()} credits
                  </p>
                  <p className="text-xs text-muted-foreground">{pack.blurb}</p>
                </div>
                <Button
                  size="sm"
                  disabled={buy.isPending}
                  onClick={() => buy.mutate(pack.id)}
                >
                  {buy.isPending && buy.variables === pack.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    pack.price
                  )}
                </Button>
              </div>
            ))}
          </div>

          {credits.data?.userId &&
            (packs.data ?? [])
              .filter((pack) => pack.buttonId)
              .map((pack) => (
                <div key={pack.id} className="space-y-2 rounded-lg border border-primary/40 p-3">
                  <p className="text-sm font-medium">
                    Quick buy — {pack.credits.toLocaleString()} credits for {pack.price}
                  </p>
                  <StripeBuyButton key={pack.buttonId} buttonId={pack.buttonId} userId={credits.data!.userId} />
                </div>
              ))}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );
}
