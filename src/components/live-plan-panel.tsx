import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Radio, Video } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createMyRoomToken,
  getMyDevSubscription,
  startDevSubscription,
  startDevTrial,
} from "@/lib/livekit.functions";
import { LiveCall } from "@/components/live-call";

/** Developer live plan (trial, monthly, yearly) + live voice/video room tester. */
export function LivePlanPanel() {
  const qc = useQueryClient();
  const sub = useQuery({ queryKey: ["dev-subscription"], queryFn: () => getMyDevSubscription() });
  const [room, setRoom] = useState("test-room");
  const [interval, setInterval] = useState<"month" | "year">("year");
  const [result, setResult] = useState<{ url: string; token: string; room: string } | null>(null);
  const [inCall, setInCall] = useState(false);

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

  const token = useMutation({
    mutationFn: () => createMyRoomToken({ data: { room } }),
    onSuccess: (r) => (r.ok ? setResult(r) : toast.error(r.error)),
    onError: () => toast.error("Enter a room name using letters, numbers, - or _."),
  });

  const s = sub.data;
  const meetUrl = result
    ? `https://meet.livekit.io/custom?liveKitUrl=${encodeURIComponent(result.url)}&token=${encodeURIComponent(result.token)}`
    : "";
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
            {s.onTrial ? `Trial · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : "Active"}
          </span>
        )}
      </div>

      {sub.isLoading ? (
        <Loader2 className="size-4 animate-spin" />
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
        </>
      )}

      <div className="flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        <KeyRound className="mt-0.5 size-3.5 shrink-0 text-primary" />
        <p>
          Which key? Use your <b className="text-foreground">Developer API key</b> (starts with{" "}
          <code>clk_live_</code>, made in the API keys section above). It works during the trial and with any paid
          plan. Keep it on your server — never put it inside a website or phone app.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Test a live room</p>
        <div className="flex gap-2">
          <Input value={room} onChange={(e) => setRoom(e.target.value)} placeholder="room name" />
          <Button variant="secondary" onClick={() => token.mutate()} disabled={token.isPending || !s?.active}>
            {token.isPending && <Loader2 className="size-4 animate-spin" />}
            Get room token
          </Button>
        </div>
        {result && (
          <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
            <p className="break-all font-mono text-muted-foreground">{result.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(result.token);
                  toast.success("Token copied");
                }}
              >
                <Copy className="size-3" /> Copy token
              </Button>
              <Button size="sm" onClick={() => setInCall(true)}>
                <Video className="size-3" /> Start call here
              </Button>
              <Button size="sm" variant="ghost" asChild>
                <a href={meetUrl} target="_blank" rel="noreferrer">Open in new tab</a>
              </Button>
            </div>
            <p className="text-muted-foreground">
              Others join the same call when your app gets a token for the same room name with your key.
            </p>
          </div>
        )}
        {result && inCall && (
          <LiveCall url={result.url} token={result.token} onLeave={() => setInCall(false)} />
        )}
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
