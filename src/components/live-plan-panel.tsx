import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Loader2, Radio, Video } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createMyRoomToken, getMyDevSubscription, startDevSubscription } from "@/lib/livekit.functions";
import { LiveCall } from "@/components/live-call";

/** Monthly developer plan + live voice/video room tester. */
export function LivePlanPanel() {
  const sub = useQuery({ queryKey: ["dev-subscription"], queryFn: () => getMyDevSubscription() });
  const [room, setRoom] = useState("test-room");
  const [result, setResult] = useState<{ url: string; token: string; room: string } | null>(null);
  const [inCall, setInCall] = useState(false);

  const subscribe = useMutation({
    mutationFn: () => startDevSubscription({ data: { returnUrl: window.location.origin } }),
    onSuccess: (r) => (r.ok ? (window.location.href = r.url) : toast.error(r.error)),
    onError: () => toast.error("Could not start the payment."),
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
          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">Active</span>
        )}
      </div>

      {sub.isLoading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : s?.active ? (
        <p className="text-sm text-muted-foreground">
          {s.plan.name} · {s.plan.price}/{s.plan.interval}
          {s.renewsAt ? ` · renews ${new Date(s.renewsAt).toLocaleDateString()}` : ""}
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3">
          <div>
            <p className="font-medium">{s?.plan.name ?? "Pellux Live Developer"}</p>
            <p className="text-sm text-muted-foreground">
              {s?.plan.price ?? "$19.99"} per month · cancel anytime
            </p>
          </div>
          <Button onClick={() => subscribe.mutate()} disabled={subscribe.isPending}>
            {subscribe.isPending && <Loader2 className="size-4 animate-spin" />}
            Subscribe monthly
          </Button>
        </div>
      )}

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
