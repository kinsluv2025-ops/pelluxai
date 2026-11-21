import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Paperclip, Mic, MicOff, Plus, X, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export type ChatPlusAction = { label: string; icon: LucideIcon; onSelect: () => void };
export type ChatAttachHandle = { images: () => string[]; clear: () => void };

const MAX = 4;

/** Shrink a picture so it uploads fast and stays under the request size limit. */
function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => reject(new Error("Could not read that picture."));
    img.src = URL.createObjectURL(file);
  });
}

export const ChatAttachBar = forwardRef<ChatAttachHandle, { onTranscript: (text: string) => void; actions?: ChatPlusAction[] }>(function ChatAttachBar(
  { onTranscript, actions = [] },
  ref,
) {
  const [shots, setShots] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<any>(null);

  useImperativeHandle(ref, () => ({ images: () => shots, clear: () => setShots([]) }), [shots]);

  const add = async (files: FileList | File[]) => {
    const all = Array.from(files);
    for (const f of all.filter((f) => !f.type.startsWith("image/"))) {
      if (f.size > 5_000_000) { toast.error(`${f.name} is too large (max 5 MB).`); continue; }
      const text = (await f.text()).slice(0, 400_000);
      onTranscript(`\n\nAttached file ${f.name}:\n\`\`\`\n${text}\n\`\`\`\n`);
      toast.success(`Attached ${f.name}`);
    }
    const list = all.filter((f) => f.type.startsWith("image/")).slice(0, MAX - shots.length);
    if (!list.length) return;
    try {
      const urls = await Promise.all(list.map(toDataUrl));
      setShots((s) => [...s, ...urls].slice(0, MAX));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add picture.");
    }
  };

  const toggleMic = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast.error("Voice typing isn't supported in this browser. Try Chrome or Edge.");
      return;
    }
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) onTranscript(e.results[i][0].transcript.trim());
    };
    rec.onerror = (e: any) => {
      if (e.error === "not-allowed") toast.error("Allow microphone access to use voice.");
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  return (
    <div
      className="space-y-2"
      onPaste={(e) => e.clipboardData.files.length && add(e.clipboardData.files)}
    >
      {shots.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {shots.map((src, i) => (
            <div key={i} className="relative size-14 overflow-hidden rounded-lg border border-border">
              <img src={src} alt={`Attached picture ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                aria-label="Remove picture"
                onClick={() => setShots((s) => s.filter((_, j) => j !== i))}
                className="absolute right-0.5 top-0.5 rounded-full bg-background/90 p-0.5"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*,text/*,.md,.json,.csv,.ts,.tsx,.js,.jsx,.css,.html,.py,.sql,.yml,.yaml,.txt"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label="More options" title="Add" className="flex size-8 items-center justify-center rounded-full border border-border transition-colors hover:border-primary/50 hover:bg-accent">
              <Plus className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
              <Paperclip className="size-4" /> Attach file
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={toggleMic}>
              {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />} {listening ? "Stop listening" : "Voice typing"}
            </DropdownMenuItem>
            {actions.length > 0 && <DropdownMenuSeparator />}
            {actions.map((x) => (
              <DropdownMenuItem key={x.label} onSelect={x.onSelect}><x.icon className="size-4" /> {x.label}</DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" aria-label="Attach file" title="Attach file" onClick={() => fileRef.current?.click()} className="flex size-8 items-center justify-center rounded-full border border-border transition-colors hover:border-primary/50 hover:bg-accent">
          <Paperclip className="size-4" />
        </button>
        {listening && (
        <button
          type="button"
          onClick={toggleMic}
          aria-pressed={listening}
          className={cn(
            "flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs transition-colors hover:border-primary/50",
            listening && "border-destructive bg-destructive/10 text-destructive",
          )}
        >
          {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
          {listening ? "Stop listening" : "Speak"}
        </button>
        )}
      </div>
    </div>
  );
});
