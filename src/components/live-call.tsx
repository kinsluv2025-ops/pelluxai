import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import type { Room, RemoteParticipant, Participant } from "livekit-client";

import { Button } from "@/components/ui/button";

type Tile = { id: string; name: string; participant: Participant };

function ParticipantTile({ tile }: { tile: Tile }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const p = tile.participant;
    const attach = () => {
      p.trackPublications.forEach((pub) => {
        const track = pub.track;
        if (!track) return;
        if (track.kind === "video" && videoRef.current) track.attach(videoRef.current);
        if (track.kind === "audio" && audioRef.current && !p.isLocal) track.attach(audioRef.current);
      });
    };
    attach();
    p.on("trackSubscribed", attach).on("localTrackPublished", attach).on("trackUnmuted", attach);
    return () => {
      p.off("trackSubscribed", attach).off("localTrackPublished", attach).off("trackUnmuted", attach);
    };
  }, [tile]);
  return (
    <div className="relative aspect-video overflow-hidden rounded-lg bg-muted">
      <video ref={videoRef} autoPlay playsInline muted={tile.participant.isLocal} className="size-full object-cover" />
      <audio ref={audioRef} autoPlay />
      <span className="absolute bottom-1 left-1 rounded bg-background/70 px-1.5 py-0.5 text-xs">
        {tile.name}
        {tile.participant.isLocal ? " (you)" : ""}
      </span>
    </div>
  );
}

/** In-app LiveKit call: camera, mic, and remote participants. */
export function LiveCall({ url, token, onLeave }: { url: string; token: string; onLeave: () => void }) {
  const roomRef = useRef<Room | null>(null);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [status, setStatus] = useState("Connecting…");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { Room, RoomEvent } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      const refresh = () => {
        const all: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values() as Iterable<RemoteParticipant>)];
        setTiles(all.map((p) => ({ id: p.identity, name: p.name || p.identity, participant: p })));
      };
      room
        .on(RoomEvent.ParticipantConnected, refresh)
        .on(RoomEvent.ParticipantDisconnected, refresh)
        .on(RoomEvent.TrackSubscribed, refresh)
        .on(RoomEvent.LocalTrackPublished, refresh)
        .on(RoomEvent.Disconnected, () => setStatus("Call ended"));
      try {
        await room.connect(url, token);
        if (cancelled) return room.disconnect();
        await room.localParticipant.enableCameraAndMicrophone().catch(() => setStatus("Allow camera and mic to be seen and heard"));
        setStatus("Live");
        refresh();
      } catch {
        setStatus("Could not join the call");
      }
    })();
    return () => {
      cancelled = true;
      void roomRef.current?.disconnect();
    };
  }, [url, token]);

  const toggleMic = async () => {
    await roomRef.current?.localParticipant.setMicrophoneEnabled(!mic);
    setMic(!mic);
  };
  const toggleCam = async () => {
    await roomRef.current?.localParticipant.setCameraEnabled(!cam);
    setCam(!cam);
  };

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">
        {status} · {tiles.length} in call
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {tiles.map((t) => (
          <ParticipantTile key={t.id} tile={t} />
        ))}
      </div>
      <div className="flex justify-center gap-2">
        <Button size="icon" variant={mic ? "secondary" : "destructive"} onClick={toggleMic} aria-label="Toggle microphone">
          {mic ? <Mic className="size-4" /> : <MicOff className="size-4" />}
        </Button>
        <Button size="icon" variant={cam ? "secondary" : "destructive"} onClick={toggleCam} aria-label="Toggle camera">
          {cam ? <Video className="size-4" /> : <VideoOff className="size-4" />}
        </Button>
        <Button size="icon" variant="destructive" onClick={onLeave} aria-label="Leave call">
          <PhoneOff className="size-4" />
        </Button>
      </div>
    </div>
  );
}
