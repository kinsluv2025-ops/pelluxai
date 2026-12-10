import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { setReplyFeedback } from "@/lib/reply-feedback.functions";

/** Stable key for a reply that has no saved id (chat answers). */
export function replyKeyFor(kind: "chat" | "build", ...parts: string[]) {
  let h = 5381;
  for (const ch of parts.join("\u0000")) h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return `${kind}:${(h >>> 0).toString(36)}`;
}

type Props = {
  text: string;
  kind: "chat" | "build";
  projectId: string;
  replyKey: string;
  prompt: string;
  initialRating?: "up" | "down" | null | undefined;
  onRetry?: (() => void) | undefined;
  retryDisabled?: boolean;
};

/** Copy, thumbs up/down (saved) and retry buttons shown under an AI reply. */
export function MessageActions({ text, kind, projectId, replyKey, prompt, initialRating, onRetry, retryDisabled }: Props) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(initialRating ?? null);
  useEffect(() => { setVote(initialRating ?? null); }, [initialRating]);
  const save = useServerFn(setReplyFeedback);
  const rate = useMutation({
    mutationFn: (rating: "up" | "down" | null) => save({ data: { projectId, replyKey, kind, rating, prompt: prompt.slice(0, 4000), reply: text.slice(0, 20000) } }),
    onError: (e, _r, prev) => { setVote((prev as "up" | "down" | null) ?? null); toast.error(e instanceof Error ? e.message : "Could not save your rating"); },
    onMutate: () => vote,
  });
  const pick = (r: "up" | "down") => {
    const next = vote === r ? null : r;
    setVote(next);
    rate.mutate(next, {
      onSuccess: () => {
        if (next) {
          window.__lovableEvents?.track?.("project.reply_rated", { kind, rating: next });
          toast.success("Thanks for the feedback");
        }
      },
    });
  };
  const btn = "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40";
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" className={btn} aria-label="Copy reply" title="Copy" disabled={!text}
        onClick={() => navigator.clipboard.writeText(text).then(() => {
          setCopied(true); setTimeout(() => setCopied(false), 1500);
          window.__lovableEvents?.track?.("project.reply_copied", { kind });
        }, () => toast.error("Could not copy"))}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
      <button type="button" className={cn(btn, vote === "up" && "text-primary")} aria-label="Good reply" aria-pressed={vote === "up"} title="Good reply" disabled={rate.isPending} onClick={() => pick("up")}>
        <ThumbsUp className={cn("size-3.5", vote === "up" && "fill-current")} />
      </button>
      <button type="button" className={cn(btn, vote === "down" && "text-destructive")} aria-label="Bad reply" aria-pressed={vote === "down"} title="Bad reply" disabled={rate.isPending} onClick={() => pick("down")}>
        <ThumbsDown className={cn("size-3.5", vote === "down" && "fill-current")} />
      </button>
      {onRetry && (
        <button type="button" className={btn} aria-label="Retry" title="Retry" disabled={retryDisabled}
          onClick={() => {
            window.__lovableEvents?.track?.(kind === "chat" ? "project.chat_answer_retried" : "project.build_request_resubmitted", {});
            onRetry();
          }}>
          <RefreshCw className="size-3.5" />
        </button>
      )}
    </div>
  );
}
