import { useState } from "react";
import { Check, Copy, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Copy, thumbs up/down and retry buttons shown under an AI reply. */
export function MessageActions({ text, onRetry, retryDisabled }: { text: string; onRetry?: (() => void) | undefined; retryDisabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const btn = "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40";
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" className={btn} aria-label="Copy reply" title="Copy" disabled={!text}
        onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => toast.error("Could not copy"))}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      <button type="button" className={cn(btn, vote === "up" && "text-primary")} aria-label="Good reply" aria-pressed={vote === "up"} title="Good reply"
        onClick={() => { setVote(vote === "up" ? null : "up"); if (vote !== "up") toast.success("Thanks for the feedback"); }}>
        <ThumbsUp className={cn("size-3.5", vote === "up" && "fill-current")} />
      </button>
      <button type="button" className={cn(btn, vote === "down" && "text-destructive")} aria-label="Bad reply" aria-pressed={vote === "down"} title="Bad reply"
        onClick={() => { setVote(vote === "down" ? null : "down"); if (vote !== "down") toast.message("Thanks — try Retry or rephrase your request"); }}>
        <ThumbsDown className={cn("size-3.5", vote === "down" && "fill-current")} />
      </button>
      {onRetry && (
        <button type="button" className={btn} aria-label="Retry" title="Retry" disabled={retryDisabled} onClick={onRetry}>
          <RefreshCw className="size-3.5" />
        </button>
      )}
    </div>
  );
}
