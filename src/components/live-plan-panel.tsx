import { createElement, useEffect, useState } from "react";
// Live plan buy button stays separate from the credit-pack one.

function StripeBuyButton({ userId }: { userId: string }) {
  useEffect(() => {
    const src = "https://js.stripe.com/v3/buy-button.js";
    if (document.querySelector(`script[src="${src}"]`)) return;
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    document.body.appendChild(el);
  }, []);
  return createElement("stripe-buy-button", {
    "buy-button-id": "buy_btn_1URe6fFpgmZLKYJP3sIUkTez",
    "publishable-key":
      "pk_live_51U69PEFpgmZLKYJP7sWZECaZ9mtUyfSwDdI3sNjxO9zkEz28oIGLvah1fg14IzmOWYH9w1UD98vHLpe06i8DtPht0070PuDtVM",
    "client-reference-id": userId,
  });
}
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Radio } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  getMyDevSubscription,
  startDevSubscription,
  startDevTrial,
} from "@/lib/livekit.functions";

/** Developer live plan (trial, monthly, yearly) for live voice/video rooms. */
export function LivePlanPanel() {
  const qc = useQueryClient();
  const sub = useQuery({ queryKey: ["dev-subscription"], queryFn: () => getMyDevSubscription() });
  const [interval, setInterval] = useState<"month" | "year">("year");

  const subscribe = useMutation({
    mutationFn: () => startDevSubscription({ data: { returnUrl: window.location.origin, interval } }),
    onSuccess: (r) => (r.ok ? (window.location.href = r.url) : toast.error(r.error)),
    onError: () => toast.error("Could not start the payment."),
  });

  const trial = useMutation({
    mutationFn: () => startDevTrial(),
    onSuccess: (r) => {
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Your 3-day free trial has started");
      void qc.invalidateQueries({ queryKey: ["dev-subscription"] });
    },
    onError: () => toast.error("Could not start the trial."),
  });

  const s = sub.data;
  const daysLeft = s?.renewsAt ? Math.max(0, Math.ceil((new Date(s.renewsAt).getTime() - Date.now()) / 86_400_000)) : 0;
  const showPlans = !s?.active || s.onTrial;

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-medium">
            <Radio className="size-4 text-primary" /> Live voice & video
          </h2>
          <p className="text-sm text-muted-foreground">
            Real-time voice and camera rooms for your own apps, called with your developer key.
          </p>
        </div>
        {s?.active && (
          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
            {s.isAdmin ? "Admin · Free" : s.onTrial ? `Trial · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : "Active"}
          </span>
        )}
      </div>

      {sub.isLoading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : s?.isAdmin ? (
        <p className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
          Admin access: unlimited live voice & video, free. No payment needed.{" "}
          <a href="#api-keys" className="font-medium text-primary underline">
            Create your key in the API keys section above →
          </a>
        </p>
      ) : (
        <>
          {s?.active && !s.onTrial && (
            <p className="text-sm text-muted-foreground">
              Paid plan{s.renewsAt ? ` · renews ${new Date(s.renewsAt).toLocaleDateString()}` : ""}
            </p>
          )}

          {!s?.trialUsed && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
              <div>
                <p className="font-medium">Try free for {s?.trialDays ?? 3} days</p>
                <p className="text-sm text-muted-foreground">No card needed. Full access to live rooms.</p>
              </div>
              <Button onClick={() => trial.mutate()} disabled={trial.isPending}>
                {trial.isPending && <Loader2 className="size-4 animate-spin" />}
                Start free trial
              </Button>
            </div>
          )}

          {showPlans && s && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="inline-flex rounded-md border border-border p-0.5 text-sm">
                {(["month", "year"] as const).map((i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setInterval(i)}
                    className={`rounded px-3 py-1 ${interval === i ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {i === "month" ? "Monthly" : "Yearly · save $36"}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-2xl font-semibold">
                    {s.plans[interval].price}
                    <span className="text-sm font-normal text-muted-foreground">/{interval}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {interval === "year" ? "Just $15 a month, billed yearly (2 months free)" : "Cancel anytime"}
                  </p>
                </div>
                <Button onClick={() => subscribe.mutate()} disabled={subscribe.isPending}>
                  {subscribe.isPending && <Loader2 className="size-4 animate-spin" />}
                  Subscribe {interval === "month" ? "monthly" : "yearly"}
                </Button>
              </div>
            </div>
          )}

          {showPlans && s && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <p className="font-medium">Subscribe with a 3-day free trial</p>
              <p className="text-sm text-muted-foreground">Card required, charged after 3 days. Cancel anytime.</p>
              <StripeBuyButton userId={s.userId} />
            </div>
          )}
        </>
      )}

      <div className="flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        <KeyRound className="mt-0.5 size-3.5 shrink-0 text-primary" />
        <p>
          Which key? Use your <b className="text-foreground">Developer API key</b> (starts with{" "}
          <code>clk_live_</code>,{" "}
          <a href="#api-keys" className="text-primary underline">
            create one here
          </a>
          ). It works during the trial, with any paid plan, and for admins. Keep it on your server — never put it
          inside a website or phone app.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Add calls to your app</p>
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{`// 1. Your server: get a room token with your Pellux key
const r = await fetch("https://pelluxai.com/api/public/v1/livekit/token", {
  method: "POST",
  headers: { Authorization: "Bearer clk_live_YOUR_KEY", "Content-Type": "application/json" },
  body: JSON.stringify({ room: "support-call", name: "Alice" }),
});
const { url, token } = await r.json();

// 2. Your web app: npm i livekit-client
import { Room } from "livekit-client";
const room = new Room();
await room.connect(url, token);
await room.localParticipant.enableCameraAndMicrophone();`}</pre>
      </div>
    </section>
  );
}
