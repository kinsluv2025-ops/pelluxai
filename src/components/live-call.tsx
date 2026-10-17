import { useEffect, useRef, useState } from "react";
import { MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Send, Video, VideoOff } from "lucide-react";
import type { Room, RemoteParticipant, Participant, Track } from "livekit-client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Tile = { id: string; name: string; participant: Participant; screen?: boolean };
type ChatMsg = { from: string; text: string; at: number; mine: boolean };

function ParticipantTile({ tile, speaking }: { tile: Tile; speaking: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [hasVideo, setHasVideo] = useState(false);
  useEffect(() => {
    const p = tile.participant;
    const attach = () => {
      let video = false;
      p.trackPublications.forEach((pub) => {
        const track = pub.track as Track | undefined;
        if (!track) return;
        const isScreen = pub.source === "screen_share";
        if (track.kind === "video" && isScreen === !!tile.screen && !pub.isMuted && videoRef.current) {
          track.attach(videoRef.current);
          video = true;
        }
        if (!tile.screen && track.kind === "audio" && audioRef.current && !p.isLocal && pub.source === "microphone")
          track.attach(audioRef.current);
      });
      setHasVideo(video);
    };
    attach();
    const evs = ["trackSubscribed", "localTrackPublished", "localTrackUnpublished", "trackUnmuted", "trackMuted", "trackUnsubscribed"] as const;
    evs.forEach((e) => (p as any).on(e, attach));
    return () => evs.forEach((e) => (p as any).off(e, attach));
  }, [tile]);
  const initials = tile.name.slice(0, 2).toUpperCase();
  return (
    <div
      className={cn(
        "relative aspect-video overflow-hidden rounded-lg bg-muted ring-2 ring-transparent transition",
        speaking && "ring-primary",
      )}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={tile.participant.isLocal}
        className={cn("size-full", tile.screen ? "object-contain" : "object-cover", !hasVideo && "hidden")}
      />
      {!hasVideo && (
        <div className="flex size-full items-center justify-center">
          <div className={cn("flex size-16 items-center justify-center rounded-full bg-primary/20 text-lg font-semibold text-primary", speaking && "animate-pulse")}>
            {initials}
          </div>
        </div>
      )}
      <audio ref={audioRef} autoPlay />
      <span className="absolute bottom-1 left-1 rounded bg-background/70 px-1.5 py-0.5 text-xs">
        {tile.name}
        {tile.participant.isLocal ? " (you)" : ""}
        {tile.screen ? " · screen" : ""}
      </span>
    </div>
  );
}

/** In-app live call: camera, mic, screen sharing, audio-only mode, and text chat. */
export function LiveCall({
  url,
  token,
  onLeave,
  audioOnly = false,
}: {
  url: string;
  token: string;
  onLeave: () => void;
  audioOnly?: boolean;
}) {
  const roomRef = useRef<Room | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(!audioOnly);
  const [screen, setScreen] = useState(false);
  const [speakers, setSpeakers] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("Connecting…");
  const [chatOpen, setChatOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [unread, setUnread] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { Room, RoomEvent } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      const refresh = () => {
        const all: Participant[] = [
          room.localParticipant,
          ...Array.from(room.remoteParticipants.values() as Iterable<RemoteParticipant>),
        ];
        const next: Tile[] = [];
        for (const p of all) {
          const name = p.name || p.identity;
          next.push({ id: p.identity, name, participant: p });
          const sharing = Array.from(p.trackPublications.values()).some((pub) => pub.source === "screen_share");
          if (sharing) next.unshift({ id: `${p.identity}:screen`, name, participant: p, screen: true });
        }
        setTiles(next);
      };
      const decoder = new TextDecoder();
      room
        .on(RoomEvent.ParticipantConnected, refresh)
        .on(RoomEvent.ParticipantDisconnected, refresh)
        .on(RoomEvent.TrackSubscribed, refresh)
        .on(RoomEvent.TrackUnsubscribed, refresh)
        .on(RoomEvent.TrackPublished, refresh)
        .on(RoomEvent.TrackUnpublished, refresh)
        .on(RoomEvent.LocalTrackPublished, refresh)
        .on(RoomEvent.LocalTrackUnpublished, refresh)
        .on(RoomEvent.ActiveSpeakersChanged, (ps: Participant[]) => setSpeakers(new Set(ps.map((p) => p.identity))))
        .on(RoomEvent.DataReceived, (payload: Uint8Array, participant?: RemoteParticipant) => {
          try {
            const msg = JSON.parse(decoder.decode(payload)) as { type: string; text: string };
            if (msg.type !== "chat" || typeof msg.text !== "string") return;
            setMessages((m) => [
              ...m,
              { from: participant?.name || participant?.identity || "Guest", text: msg.text.slice(0, 2000), at: Date.now(), mine: false },
            ]);
            if (!chatOpenRef.current) setUnread((n) => n + 1);
          } catch {
            /* ignore non-chat data */
          }
        })
        .on(RoomEvent.Disconnected, () => setStatus("Call ended"));
      try {
        await room.connect(url, token);
        if (cancelled) return room.disconnect();
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => setStatus("Allow your mic to be heard"));
        if (!audioOnly) await room.localParticipant.setCameraEnabled(true).catch(() => setCam(false));
        setStatus(audioOnly ? "Live · voice only" : "Live");
        refresh();
      } catch {
        setStatus("Could not join the call");
      }
    })();
    return () => {
      cancelled = true;
      void roomRef.current?.disconnect();
    };
  }, [url, token, audioOnly]);

  const toggleMic = async () => {
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!mic);
    setMic(!mic);
  };
  const toggleCam = async () => {
    await roomRef.current?.localParticipant.setCameraEnabled(!cam).catch(() => undefined);
    setCam(!cam);
  };
  const toggleScreen = async () => {
    try {
      await roomRef.current?.localParticipant.setScreenShareEnabled(!screen);
      setScreen(!screen);
    } catch {
      setScreen(false);
    }
  };
  const sendChat = async () => {
    const text = draft.trim();
    const room = roomRef.current;
    if (!text || !room) return;
    await room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ type: "chat", text })), {
      reliable: true,
    });
    setMessages((m) => [...m, { from: "You", text, at: Date.now(), mine: true }]);
    setDraft("");
  };

  const people = tiles.filter((t) => !t.screen);

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">
        {status} · {people.length} in call: {people.map((t) => t.name).join(", ")}
      </p>
      <div className={cn("flex flex-col gap-3", chatOpen && "lg:flex-row")}>
        <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
          {tiles.map((t) => (
            <ParticipantTile key={t.id} tile={t} speaking={!t.screen && speakers.has(t.participant.identity)} />
          ))}
        </div>
        {chatOpen && (
          <div className="flex h-72 flex-col rounded-lg border border-border lg:w-72">
            <div className="flex-1 space-y-2 overflow-y-auto p-2 text-sm">
              {messages.length === 0 && <p className="text-xs text-muted-foreground">No messages yet.</p>}
              {messages.map((m, i) => (
                <div key={i} className={cn("rounded-md px-2 py-1", m.mine ? "ml-6 bg-primary/15" : "mr-6 bg-muted")}>
                  <p className="text-[10px] text-muted-foreground">{m.from}</p>
                  <p className="break-words">{m.text}</p>
                </div>
              ))}
            </div>
            <form
              className="flex gap-1 border-t border-border p-2"
              onSubmit={(e) => {
                e.preventDefault();
                void sendChat();
              }}
            >
              <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message…" maxLength={2000} />
              <Button size="icon" type="submit" aria-label="Send message">
                <Send className="size-4" />
              </Button>
            </form>
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="icon" variant={mic ? "secondary" : "destructive"} onClick={toggleMic} aria-label="Toggle microphone">
          {mic ? <Mic className="size-4" /> : <MicOff className="size-4" />}
        </Button>
        <Button size="icon" variant={cam ? "secondary" : "outline"} onClick={toggleCam} aria-label="Toggle camera">
          {cam ? <Video className="size-4" /> : <VideoOff className="size-4" />}
        </Button>
        <Button size="icon" variant={screen ? "default" : "secondary"} onClick={toggleScreen} aria-label="Share screen">
          <MonitorUp className="size-4" />
        </Button>
        <Button
          size="icon"
          variant={chatOpen ? "default" : "secondary"}
          onClick={() => {
            setChatOpen(!chatOpen);
            setUnread(0);
          }}
          aria-label="Toggle chat"
          className="relative"
        >
          <MessageSquare className="size-4" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 rounded-full bg-destructive px-1 text-[10px] text-destructive-foreground">
              {unread}
            </span>
          )}
        </Button>
        <Button size="icon" variant="destructive" onClick={onLeave} aria-label="Leave call">
          <PhoneOff className="size-4" />
        </Button>
      </div>
    </div>
  );
}
