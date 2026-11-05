import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

const MAX_SECONDS = 120;

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  for (const t of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return "";
}

/** Records speech with the microphone and appends the transcribed text to the input. Works on phones and all modern browsers. */
export function VoiceInputButton({ onText }: { onText: (text: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "working">("idle");
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const cleanup = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => () => {
    if (recRef.current?.state === "recording") recRef.current.stop();
    cleanup();
  }, []);

  const send = async (blob: Blob) => {
    if (blob.size < 1000) {
      toast.error("No speech was recorded. Hold the mic a bit longer.");
      setState("idle");
      return;
    }
    setState("working");
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Please sign in again to use voice input.");
      const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
      const form = new FormData();
      form.append("file", new File([blob], `speech.${ext}`, { type: blob.type.split(";")[0] || "audio/webm" }));
      const res = await fetch("/api/transcribe", { method: "POST", body: form, headers: { Authorization: `Bearer ${token}` } });
      const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(json.error || "Voice input failed.");
      if (json.text) onText(json.text);
      else toast.error("I couldn't hear any words. Try again closer to the mic.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Voice input failed.");
    } finally {
      setState("idle");
    }
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error("This browser can't use the microphone. Try Chrome or Safari.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = (e as DOMException)?.name;
      toast.error(
        name === "NotAllowedError"
          ? "Microphone is blocked. Allow it in your browser's site settings, then try again."
          : name === "NotFoundError"
            ? "No microphone was found on this device."
            : "The microphone is busy or unavailable.",
      );
      return;
    }
    streamRef.current = stream;
    const mime = pickMime();
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      cleanup();
      void send(new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" }));
    };
    recRef.current = rec;
    rec.start(250);
    setState("recording");
    timerRef.current = window.setTimeout(() => rec.state === "recording" && rec.stop(), MAX_SECONDS * 1000);
  };

  const toggle = () => {
    if (state === "recording") recRef.current?.stop();
    else if (state === "idle") void start();
  };

  return (
    <Button
      type="button"
      variant={state === "recording" ? "destructive" : "outline"}
      aria-label={state === "recording" ? "Stop and transcribe" : "Speak your message"}
      onClick={toggle}
      disabled={state === "working"}
      className={cn(state === "recording" && "motion-safe:animate-pulse")}
    >
      {state === "working" ? (
        <Loader2 className="size-4 animate-spin" />
      ) : state === "recording" ? (
        <Square className="size-4" />
      ) : (
        <Mic className="size-4" />
      )}
    </Button>
  );
}
