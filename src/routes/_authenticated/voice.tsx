import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Loader2, Mic } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MediaStudioTabs } from "@/components/media-studio-tabs";
import { supabase } from "@/integrations/supabase/client";
import { VOICES } from "@/lib/voices";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/voice")({
  head: () => ({
    meta: [
      { title: "Voice Studio — Pellux AI" },
      { name: "description", content: "Turn text into natural speech with Pellux AI Voice Studio." },
      { property: "og:title", content: "Voice Studio — Pellux AI" },
      { property: "og:description", content: "Turn text into natural speech with Pellux AI Voice Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: VoicePage,
});

const COST = 8;

function VoicePage() {
  const [text, setText] = useState("");
  const [voice, setVoice] = useState<string>(VOICES[0].id);
  const [busy, setBusy] = useState(false);
  const [audio, setAudio] = useState<string | null>(null);

  async function generate() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/voice", {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ text, voiceId: voice }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? "Couldn't make the audio.");
      }
      const blob = await res.blob();
      if (audio) URL.revokeObjectURL(audio);
      setAudio(URL.createObjectURL(blob));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't make the audio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-8">
      <MediaStudioTabs />
      <PageHeader title="Voice Studio" description="Type anything and hear it spoken in a natural voice." />
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value.slice(0, 2500))}
        placeholder="Welcome to Pellux AI…"
        className="min-h-40"
      />
      <p className="text-right text-xs text-muted-foreground">{text.length}/2500</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {VOICES.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setVoice(v.id)}
            className={cn(
              "rounded-xl border border-border bg-card p-3 text-left transition-colors",
              voice === v.id ? "border-primary ring-1 ring-primary" : "hover:bg-accent",
            )}
          >
            <div className="text-sm font-medium">{v.name}</div>
            <div className="text-xs text-muted-foreground">{v.note}</div>
          </button>
        ))}
      </div>
      <Button onClick={generate} disabled={busy || !text.trim()} className="w-full">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mic className="mr-2 h-4 w-4" />}
        Make voice · {COST} credits
      </Button>
      {audio && (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <audio controls src={audio} className="w-full" />
          <Button asChild variant="outline" size="sm">
            <a href={audio} download="pellux-voice.mp3">
              <Download className="mr-2 h-4 w-4" /> Download
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
