import { useState } from "react";
import { Phone } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { LiveCall } from "@/components/live-call";
import { createMyRoomToken } from "@/lib/livekit.functions";

/** Workspace button that opens a live voice/video call in a dialog. */
export function LiveCallLauncher() {
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState("team-room");
  const [audioOnly, setAudioOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<{ url: string; token: string } | null>(null);

  const join = async () => {
    setBusy(true);
    try {
      const res = await createMyRoomToken({ data: { room } });
      if (!res.ok) { toast.error(res.error); return; }
      setSession({ url: res.url, token: res.token });
    } catch {
      toast.error("Could not start the call.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setSession(null);
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Phone className="size-4" /> Call
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Live call</DialogTitle>
        </DialogHeader>
        {session ? (
          <LiveCall url={session.url} token={session.token} audioOnly={audioOnly} onLeave={() => setSession(null)} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Anyone who joins the same room name will be in your call.</p>
            <Input
              value={room}
              onChange={(e) => setRoom(e.target.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64))}
              placeholder="Room name"
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} />
              Voice only (camera off)
            </label>
            <Button onClick={join} disabled={busy || !room}>
              {busy ? "Joining…" : "Join call"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
