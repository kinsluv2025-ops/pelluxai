import { playSound } from "@/lib/sound-effects";
import { createClientId } from "@/lib/client-id";
import { useEffect, useRef, useState } from "react";
import { useDraft } from "@/hooks/use-draft";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Brain, Copy, Palette, Download, FileText, Paperclip, Plus, RefreshCw, Square, Trash2, Pencil, X, Volume2, ArrowUp, Menu, Image, Film, MessageCircle, Sparkles } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ChatMediaCard } from '@/components/chat-media-card';
import { createChatMedia } from '@/lib/chat-media.functions';
import { detectMediaIntent, parseChatMedia, type ChatMedia } from '@/lib/chat-media';
import { BrandLogo } from "@/components/brand-logo";
import { VoiceInputButton } from "@/components/voice-input-button";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { GenerationImage } from "@/components/generation-image";
import { isPrivateGenerationMedia } from "@/lib/generation-media";
import {
  createConversation,
  deleteConversation,
  listConversations,
  listMessages,
  renameConversation,
  saveMessage,
  extractImageText,
} from "@/lib/app.functions";
import { TEXT_MODELS, DEFAULT_TEXT_MODEL, VIDEO_MODELS } from "@/lib/ai/types";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TEXT_CHARS,
  type ChatAttachment,
} from "@/lib/validation";
import { ChatChart, parseChartSpec } from "@/components/chat-chart";
import { cn } from "@/lib/utils";
import { CodeBlock, CopyButton } from "@/components/code-block";
import { readChatStream } from "@/lib/chat-stream";
import { CHAT_VIDEO_MODEL, createVideoStartGuard } from '@/lib/video-progress';

const DEEP_MODEL = "google/gemini-3.1-pro-preview";

/** Splits a leading <think>…</think> reasoning block from the answer. */
function splitThinking(content: string): { thinking: string | null; answer: string; open: boolean } {
  const m = content.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if (!m) return { thinking: null, answer: content, open: false };
  return { thinking: (m[1] ?? "").trim(), answer: content.slice(m[0].length), open: !m[2] };
}

/** Renders assistant markdown, turning ```chart blocks into interactive charts. */
function MessageBody({ content: raw }: { content: string }) {
  const { thinking, answer: content, open } = splitThinking(raw);
  const parts = content.split(/```chart\s*\n([\s\S]*?)(?:```|$)/g);
  return (
    <div className="prose prose-invert max-w-none prose-pre:bg-muted prose-pre:text-foreground">
      {thinking !== null && (
        <details open={open} className="not-prose mb-3 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <Brain className="size-3.5" /> {open ? "Thinking…" : "Thinking process"}
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{thinking}</p>
        </details>
      )}
      {parts.map((part, index) => {
        if (index % 2 === 1) {
          const spec = parseChartSpec(part);
          if (spec) return <ChatChart key={index} spec={spec} />;
          return null; // still streaming or malformed JSON
        }
        if (!part.trim()) return null;
        return (
          <Markdown
            key={index}
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeHighlight]}
            components={{
              pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
              img: ({ src, alt }) => typeof src === "string" && isPrivateGenerationMedia(src)
                ? <span className="my-2 block max-w-md overflow-hidden rounded-xl border border-border bg-card pb-2"><GenerationImage url={src} alt={alt ?? "Design"} /></span>
                : <img src={typeof src === "string" ? src : undefined} alt={alt ?? ""} className="my-2 max-w-md rounded-xl" />,
            }}
          >
            {part}
          </Markdown>
        );
      })}
    </div>
  );
}

type ChatSearch = { c?: string | undefined };

export const Route = createFileRoute("/_authenticated/chat")({
  validateSearch: (search: Record<string, unknown>): ChatSearch => ({
    c: typeof search["c"] === "string" ? (search["c"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Chat — Pellux AI" },
      { name: "description", content: "Streaming AI conversations saved to your Pellux AI account." },
      { property: "og:title", content: "Chat — Pellux AI" },
      { property: "og:description", content: "Streaming AI conversations saved to your Pellux AI account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatPage,
});


type UIMessage = { id: string; role: "user" | "assistant"; content: string; created_at?: string };

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const TEXT_EXTENSIONS =
  /\.(txt|md|markdown|json|csv|ya?ml|ts|tsx|js|jsx|css|html|py|rb|go|rs|java|sql|sh|env\.example)$/i;

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the file."));
    reader.readAsDataURL(file);
  });
}

/** Client-side conversion; the server re-validates every attachment. */
async function toAttachment(file: File): Promise<ChatAttachment> {
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error(`${file.name} is larger than 2 MB.`);
  if (file.type.startsWith("image/")) {
    return {
      kind: "image",
      name: file.name.slice(0, 120),
      mimeType: file.type === "image/jpg" ? "image/jpeg" : file.type,
      dataUrl: await readAsDataUrl(file),
    };
  }
  if (file.type.startsWith("text/") || TEXT_EXTENSIONS.test(file.name)) {
    const text = (await file.text()).slice(0, MAX_ATTACHMENT_TEXT_CHARS);
    if (!text.trim()) throw new Error(`${file.name} is empty.`);
    return { kind: "text", name: file.name.slice(0, 120), mimeType: file.type || "text/plain", text };
  }
  throw new Error(`${file.name} is not a supported attachment (images or text files only).`);
}

/** Opens the print dialog with just this reply so it can be saved as PDF. */
function exportMessagePdf(id: string) {
  const el = document.getElementById(`msg-body-${id}`);
  const w = window.open("", "_blank");
  if (!el || !w) { toast.error("Allow pop-ups to export the PDF."); return; }
  w.document.write(`<!doctype html><html><head><title>Pellux AI document</title><style>body{font-family:Georgia,serif;max-width:760px;margin:40px auto;padding:0 24px;color:#111;line-height:1.6}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 8px}pre{background:#f4f4f4;padding:12px;white-space:pre-wrap}button{display:none}</style></head><body>${el.innerHTML}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}

/** Opens a ```html design block as a live page in a new tab. */
function openDesign(content: string) {
  const m = content.match(/```html\s*\n([\s\S]*?)```/);
  if (!m) return false;
  // Run AI-written HTML only inside a sandboxed frame with an opaque origin,
  // so its scripts can never reach Pellux sessions or storage.
  const esc = (m[1] ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const shell = `<!doctype html><meta charset="utf-8"><title>Design preview</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc}"></iframe>`;
  const url = URL.createObjectURL(new Blob([shell], { type: "text/html" }));
  window.open(url, "_blank", "noopener");
  return true;
}

function downloadReply(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "pellux-chat.txt";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) { toast.error("Read aloud is not supported in this browser."); return; }
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g, "").slice(0, 4000)));
}

function ChatPage() {
  const { c } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();

  const [historyOpen, setHistoryOpen] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [model, setModel] = useState<string>(DEFAULT_TEXT_MODEL);
  const [input, setInput] = useDraft(`chat:${c ?? "new"}`);
  const [streaming, setStreaming] = useState("");
  const [localReplies, setLocalReplies] = useState<Record<string, UIMessage[]>>({});
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [creationMode, setCreationMode] = useState<'chat' | 'image' | 'video'>('chat');
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaStatus, setMediaStatus] = useState('');
  const [videoModel, setVideoModel] = useState<string>(CHAT_VIDEO_MODEL);
  const mediaStartGuard = useRef(createVideoStartGuard());
  const responding = busy || submitting || mediaBusy;
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  // Keyed by image data URL while OCR extraction is in flight.
  const [ocrPending, setOcrPending] = useState<Record<string, boolean>>({});
  // Session record of what was actually sent with each message, for confirmation.
  const [sentAttachments, setSentAttachments] = useState<Record<string, ChatAttachment[]>>({});
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  const conversations = useQuery({ queryKey: ["conversations"], queryFn: () => listConversations() });
  const messages = useQuery({
    queryKey: ["messages", c],
    queryFn: () => (c ? listMessages({ data: { conversationId: c } }) : Promise.resolve([])),
    enabled: Boolean(c),
  });

  const list = [...((messages.data ?? []) as UIMessage[]), ...(c ? localReplies[c] ?? [] : [])];

  useEffect(() => {
    const el = messagesRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [list.length, streaming, responding]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  useEffect(() => setHistoryOpen(false), [c]);

  const removeConversation = useMutation({
    mutationFn: (id: string) => deleteConversation({ data: { id } }),
    onSuccess: async (_r, id) => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (id === c) void navigate({ search: { c: undefined } });
    },
  });

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const next: ChatAttachment[] = [];
    for (const file of Array.from(files)) {
      if (attachments.length + next.length >= MAX_ATTACHMENTS) {
        toast.error(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        break;
      }
      try {
        next.push(await toAttachment(file));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not attach that file.");
      }
    }
    if (!next.length) return;
    setAttachments((current) => [...current, ...next]);

    // OCR runs in the background so the composer stays responsive.
    for (const file of next) {
      if (file.kind !== "image") continue;
      setOcrPending((current) => ({ ...current, [file.dataUrl]: true }));
      void extractImageText({ data: { dataUrl: file.dataUrl, name: file.name } })
        .then((result) => {
          if (!result.text) return;
          setAttachments((current) =>
            current.map((a) =>
              a.kind === "image" && a.dataUrl === file.dataUrl ? { ...a, ocrText: result.text } : a,
            ),
          );
        })
        .catch(() => undefined)
        .finally(() =>
          setOcrPending((current) => {
            const rest = { ...current };
            delete rest[file.dataUrl];
            return rest;
          }),
        );
    }
  }

  async function streamAnswer(
    conversationId: string,
    history: UIMessage[],
    files: ChatAttachment[] = [],
  ) {
    const controller = abortRef.current ?? new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setStreaming("");
    let full = "";
    let saved = false;
    try {
      controller.signal.throwIfAborted();
      const { data: session } = await supabase.auth.getSession();
      controller.signal.throwIfAborted();
      const token = session.session?.access_token;
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: controller.signal,
        body: JSON.stringify({ conversationId, model, messages: history.map((m) => {
          const media = parseChatMedia(m.content);
          return { role: m.role, content: media ? `Created ${media.kind}: ${media.prompt}` : m.content };
        }), ...(files.length ? { attachments: files } : {}) }),
      });
      if (res.status === 499 || controller.signal.aborted) return;
      if (!res.ok || !res.body) {
        const payload = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error ?? "The AI service is unavailable right now.");
      }
      const result = await readChatStream(res.body, (text) => { full = text; setStreaming(text); }, controller.signal);
      saved = result.saved;
      if (full.trim()) playSound("success");
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      try {
        if (full.trim() && !saved) {
          const content = controller.signal.aborted ? `${full}\n\n_Stopped._` : `${full}\n\n_Reply interrupted._`;
          // Interrupted text is display-only; it cannot become trusted model history.
          const row: UIMessage = { id: createClientId(), role: "assistant", content, created_at: new Date().toISOString() };
          setLocalReplies(current => ({ ...current, [conversationId]: [...(current[conversationId] ?? []), row] }));
        }
        await queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
        setStreaming("");
      } catch {
        toast.error("Your reply is still visible, but could not be saved.");
      }
      setBusy(false);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function send(text: string) {
    const typed = text.trim();
    if (!typed || responding) return;
    const content = typed;
    const intent = creationMode === 'chat' ? detectMediaIntent(typed) : creationMode;
    if (intent === 'image' && attachments.length) {
      toast.error('Image creation uses your description. Remove attachments first, or use Video to animate a picture.');
      return;
    }
    if (intent === 'video' && attachments.some(file => file.kind !== 'image')) {
      toast.error('Video creation accepts a starting picture, not text files.');
      return;
    }
    if (intent !== 'chat' && !mediaStartGuard.current.begin()) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    try {
    let conversationId = c;
    if (!conversationId) {
      const conversation = await createConversation({
        data: { title: content.slice(0, 60), model },
      });
      conversationId = conversation.id;
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      void navigate({ search: { c: conversationId } });
    }

    controller.signal.throwIfAborted();
    setInput("");
    const files = attachments;
    setAttachments([]);
    const stored = files.length
      ? `${content}\n\n_Attached: ${files.map((f) => `${f.name} (${f.mimeType})`).join(", ")}_`
      : content;
    const saved = await saveMessage({ data: { conversationId, role: "user", content: stored } });
    if (files.length) {
      setSentAttachments((current) => ({ ...current, [(saved as UIMessage).id]: files }));
    }
    await queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
    controller.signal.throwIfAborted();
    if (intent !== 'chat') {
      setMediaBusy(true);
      setMediaStatus(intent === 'image' ? 'Creating image…' : 'Starting video…');
      try {
        const source = files.find(file => file.kind === 'image');
        const reply = await createChatMedia({ data: { conversationId, prompt: content, kind: intent, aspectRatio,
          ...(intent === 'video' && videoModel ? { model: videoModel } : {}),
          ...(intent === 'video' && source?.kind === 'image' ? { sourceUrl: source.dataUrl } : {}) } });
        queryClient.setQueryData<UIMessage[]>(['messages', conversationId], current => [...(current ?? []), reply as UIMessage]);
        await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] });
        await queryClient.invalidateQueries({ queryKey: ['profile'] });
        playSound('success');
      } catch (error) {
        setInput(content);
        setAttachments(files);
        const reason = error instanceof Error ? error.message : 'Media creation could not start.';
        const row: UIMessage = { id: createClientId(), role: 'assistant', content: `${intent === 'video' ? 'Video' : 'Image'} creation could not finish: ${reason}`, created_at: new Date().toISOString() };
        setLocalReplies(current => ({ ...current, [conversationId]: [...(current[conversationId] ?? []), row] }));
        await queryClient.invalidateQueries({ queryKey: ['messages', conversationId] });
        throw error;
      } finally { setMediaBusy(false); setMediaStatus(''); }
    } else {
      await streamAnswer(conversationId, [...list, saved as UIMessage], files);
    }
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : "Could not send your message.");
    } finally {
      setSubmitting(false);
      if (intent !== 'chat') mediaStartGuard.current.finish();
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function regenerate() {
    if (!c || responding) return;
    const lastAssistant = [...list].reverse().find((m) => m.role === "assistant");
    const media = lastAssistant && parseChatMedia(lastAssistant.content);
    if (media) { setCreationMode(media.kind); setInput(media.prompt); return; }
    if (lastAssistant?.created_at) {
      const { deleteMessagesFrom } = await import("@/lib/app.functions");
      await deleteMessagesFrom({
        data: { conversationId: c, createdAt: lastAssistant.created_at },
      });
      await queryClient.invalidateQueries({ queryKey: ["messages", c] });
    }
    const history = list.filter((m) => m.id !== lastAssistant?.id);
    await streamAnswer(c, history);
  }

  async function editAndResend(message: UIMessage) {
    if (!c) return;
    const next = window.prompt("Edit your message", message.content);
    if (!next?.trim() || !message.created_at) return;
    const { deleteMessagesFrom } = await import("@/lib/app.functions");
    await deleteMessagesFrom({ data: { conversationId: c, createdAt: message.created_at } });
    await queryClient.invalidateQueries({ queryKey: ["messages", c] });
    await send(next);
  }

  async function prepareAnimation(media: ChatMedia) {
    if (responding || !media.url) return;
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(media.url, { headers: isPrivateGenerationMedia(media.url) && data.session
        ? { Authorization: `Bearer ${data.session.access_token}` } : {} });
      if (!response.ok) throw new Error('Could not load the starting picture.');
      const blob = await response.blob();
      const file = new File([blob], 'starting-image.png', { type: blob.type || 'image/png' });
      const dataUrl = await readAsDataUrl(file);
      if (dataUrl.length > 8_000_000) throw new Error('This starting picture is too large for video creation.');
      setAttachments([{ kind: 'image', name: file.name, mimeType: file.type, dataUrl }]);
      setCreationMode('video');
      setInput(`Animate this picture: ${media.prompt}`);
      composerRef.current?.focus();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not prepare this picture.'); }
  }

  return (
    <div className="pellux-chat relative flex h-[calc(100dvh-3.25rem-4rem)] min-h-0 overflow-hidden bg-background text-foreground md:h-dvh">
      {historyOpen && <Button variant="ghost" className="absolute inset-0 z-20 h-full w-full rounded-none bg-background/80 lg:hidden" aria-label="Dismiss chat history" onClick={() => setHistoryOpen(false)} /> }
      <aside aria-label="Chat history" className={cn("absolute inset-y-0 left-0 z-30 w-64 shrink-0 flex-col border-r border-border bg-card lg:static lg:flex", historyOpen ? "flex" : "hidden")}>
        <div className="p-3">
          <div className="flex items-center gap-1">
          <Button variant="outline" className="min-w-0 flex-1 justify-start gap-2 rounded-lg" onClick={() => { setHistoryOpen(false); setAttachments([]); void navigate({ search: { c: undefined } }); }}>
            <Plus className="size-4" /> New chat
          </Button>
          <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Close chat history" onClick={() => setHistoryOpen(false)}><X className="size-4" /></Button>
          </div>
          <p className="mt-4 px-2 text-xs uppercase text-muted-foreground">Saved chats</p>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          {(conversations.data ?? []).map((conversation) => (
            <div
              key={conversation.id}
              className={cn(
                "group flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm hover:bg-accent",
                conversation.id === c && "bg-accent",
              )}
            >
              <Button variant="ghost"
                className="min-w-0 flex-1 justify-start truncate px-0 text-left"
                onClick={() => navigate({ search: { c: conversation.id } })}
              >
                <span className="truncate">{conversation.title}</span>
              </Button>
              <Button variant="ghost" size="icon"
                aria-label="Rename conversation"
                className="size-7 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                onClick={async () => {
                  const title = window.prompt("Rename conversation", conversation.title);
                  if (!title) return;
                  await renameConversation({ data: { id: conversation.id, title } });
                  await queryClient.invalidateQueries({ queryKey: ["conversations"] });
                }}
              >
                <Pencil className="size-3.5 text-muted-foreground" />
              </Button>
              <Button variant="ghost" size="icon"
                aria-label="Delete conversation"
                className="size-7 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                onClick={() => removeConversation.mutate(conversation.id)}
              >
                <Trash2 className="size-3.5 text-muted-foreground" />
              </Button>
            </div>
          ))}
          {conversations.data?.length === 0 && (
            <p className="px-2 py-4 text-xs text-muted-foreground">No conversations yet.</p>
          )}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-4 text-sm text-muted-foreground"><BrandLogo compact /> Your saved conversations</div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-border px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Button variant="ghost" size="icon" className="size-8 shrink-0 lg:hidden" aria-label="Open chat history" aria-expanded={historyOpen} onClick={() => setHistoryOpen(true)}><Menu className="size-4" /></Button>
            <h1 className="truncate text-base font-medium">Pellux Chat</h1>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">Private chat</span>
            <DropdownMenu><DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5" aria-label="Open menu"><Menu className="size-4" />Menu</Button>
            </DropdownMenuTrigger><DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={() => { setAttachments([]); void navigate({ search: { c: undefined } }); }}><Plus className="size-4" />New chat</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setHistoryOpen(true)}><MessageCircle className="size-4" />Chat history</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setModel(model === DEEP_MODEL ? DEFAULT_TEXT_MODEL : DEEP_MODEL)}><Brain className="size-4" />{model === DEEP_MODEL ? "Turn off deep thinking" : "Deep thinking"}</DropdownMenuItem>
              <DropdownMenuItem disabled={responding} onSelect={() => fileInputRef.current?.click()}><Paperclip className="size-4" />Attach files</DropdownMenuItem>
              <DropdownMenuItem disabled={responding} onSelect={() => setCreationMode('image')}><Image className="size-4" />Create image</DropdownMenuItem>
              <DropdownMenuItem disabled={responding} onSelect={() => setCreationMode('video')}><Film className="size-4" />Create video</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void navigate({ to: "/" })}><Sparkles className="size-4" />Home</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
          </div>
        </header>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-4 py-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={model === DEEP_MODEL ? "default" : "outline"}
            aria-pressed={model === DEEP_MODEL}
            onClick={() => setModel(model === DEEP_MODEL ? DEFAULT_TEXT_MODEL : DEEP_MODEL)}
          >
            <Brain className="size-4" /> Deep thinking
          </Button>
          <select
            aria-label="Model"
            className="min-w-0 max-w-44 rounded-md border border-input bg-background px-2 py-1.5 text-xs"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {TEXT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          </div>

        </div>

        <div ref={messagesRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-6">
          {!c && !list.length && !responding && (
            <div className="mx-auto max-w-2xl py-12 text-center sm:py-20">
              <BrandLogo compact className="mb-4 justify-center" imageClassName="size-12" />
              <h2 className="mb-2 text-xl font-medium">How can I help you today?</h2>
            </div>
          )}

          <div className="mx-auto max-w-3xl space-y-4">
            {list.map((message) => {
              const media = message.role === 'assistant' ? parseChatMedia(message.content) : null;
              return (
              <article
                key={message.id}
                className={cn(
                  "group",
                  message.role === "user" ? "ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-3" : "px-1 py-2",
                )}
              >
                <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{message.role === "user" ? "You" : "Pellux AI"}</span>
                  <div className="flex gap-2 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">
                    {message.role === "user" && (
                      <button aria-label="Edit and resend" onClick={() => void editAndResend(message)}>
                        <Pencil className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div id={`msg-body-${message.id}`}>{media
                  ? <ChatMediaCard media={media} onAnimate={(media) => void prepareAnimation(media)} />
                  : <MessageBody content={message.content} />}</div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyButton text={media?.prompt ?? message.content} label="Copy message" />
                  {message.role === "assistant" && !media && (
                    <>
                      <Button type="button" size="sm" variant="ghost" aria-label="Read aloud" title="Read aloud" onClick={() => speak(message.content)}>
                        <Volume2 className="size-3.5" />
                      </Button>
                      <Button type="button" size="icon" variant="ghost" aria-label="Download reply" title="Download reply" onClick={() => downloadReply(message.content)}><Download className="size-3.5" /></Button>
                      {message.id === [...list].reverse().find(m => m.role === "assistant")?.id && <Button type="button" size="icon" variant="ghost" aria-label="Regenerate reply" title="Regenerate reply" disabled={responding} onClick={() => void regenerate()}><RefreshCw className="size-3.5" /></Button>}
                      <Button type="button" size="sm" variant="ghost" onClick={() => exportMessagePdf(message.id)}>
                        <Download className="size-3.5" /> Save as PDF
                      </Button>
                      {/```html/.test(message.content) && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => openDesign(message.content)}>
                          <Palette className="size-3.5" /> Open design
                        </Button>
                      )}
                    </>
                  )}
                </div>
                {sentAttachments[message.id]?.length ? (
                  <div className="mt-3 border-t border-border/60 pt-3">
                    <p className="mb-2 text-xs text-muted-foreground">
                      Context sent with this message
                    </p>
                    <AttachmentGrid files={sentAttachments[message.id] ?? []} />
                  </div>
                ) : null}
              </article>
            ); })}

            {responding && !streaming && (
              <div role="status" aria-label="Pellux AI is preparing a reply" className="px-4 py-3">
                <p className="mb-2 text-xs text-muted-foreground">Pellux AI</p>
                <div className="flex h-6 items-center gap-3 text-sm text-muted-foreground">
                  <span aria-hidden="true" className="flex items-center gap-1">
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse [animation-delay:150ms]" />
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse [animation-delay:300ms]" />
                  </span>
                  <span>{mediaStatus || 'Preparing a reply…'}</span>
                </div>
              </div>
            )}
            {streaming && (
              <article className="px-1 py-2">
                <p className="mb-2 text-xs text-muted-foreground">Pellux AI</p>
                <MessageBody content={streaming} />
              </article>
            )}
          </div>
        </div>

        <form
          className="shrink-0 border-t border-border p-3 sm:p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <div className="mx-auto max-w-3xl space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Creation mode" className="flex items-center gap-1">
                {([{ id: 'chat', label: 'Chat', Icon: MessageCircle }, { id: 'image', label: 'Image', Icon: Image }, { id: 'video', label: 'Video', Icon: Film }] as const).map(({ id, label, Icon }) =>
                  <Button key={id} type="button" size="sm" variant={creationMode === id ? 'secondary' : 'ghost'} disabled={responding} aria-pressed={creationMode === id} onClick={() => setCreationMode(id)}><Icon className="size-4" />{label}</Button>)}
              </div>
              {creationMode !== 'chat' && <>
                <select aria-label="Aspect ratio" value={aspectRatio} disabled={responding} onChange={e => {
                  const value = e.target.value;
                  if (value === '1:1' || value === '16:9' || value === '9:16') setAspectRatio(value);
                }} className="rounded-md border border-input bg-background px-2 py-1 text-xs">
                  <option value="1:1">Square</option><option value="16:9">Landscape</option><option value="9:16">Portrait</option>
                </select>
                <span className="text-xs text-muted-foreground">{creationMode === 'video' ? '5 seconds · Uses video credits' : 'Uses image credits'}</span>
              </>}
              {creationMode === 'video' && <select aria-label="Video model" value={videoModel} disabled={responding}
                onChange={e => setVideoModel(e.target.value)} className="max-w-full rounded-md border border-input bg-background px-2 py-1 text-xs">
                {VIDEO_MODELS.map((item, index) => <option key={item.id} value={item.id}>{index < 4 ? item.label : `Pellux Video Alternate ${index - 3}`}</option>)}
              </select>}
            </div>
            {attachments.length > 0 && (
              <AttachmentGrid
                files={attachments}
                ocrPending={ocrPending}
                onRemove={(i) => setAttachments((c) => c.filter((_, j) => j !== i))}
              />
            )}
            <div className="flex items-end gap-1 rounded-2xl border border-border bg-muted p-2 focus-within:border-ring">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,text/*,.md,.json,.csv,.ts,.tsx,.js,.jsx,.css,.html,.py,.sql,.yml,.yaml"
              className="hidden"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <DropdownMenu><DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" className="shrink-0 rounded-full" disabled={responding} aria-label="Chat options"><Plus className="size-4" /></Button>
            </DropdownMenuTrigger><DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}><Paperclip className="size-4" />Attach files</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setCreationMode('image')}><Image className="size-4" />Create image</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setCreationMode('video')}><Film className="size-4" />Create video</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
            <Textarea
              ref={composerRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={creationMode === 'image' ? 'Describe your image…' : creationMode === 'video' ? 'Describe your video…' : 'Message Pellux…'}
              rows={1}
              className="max-h-40 min-h-10 flex-1 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
              aria-label="Message"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
            />
            <VoiceInputButton onText={(t) => setInput((c) => (c.trim() ? `${c.trimEnd()} ${t}` : t))} />
            {responding && !mediaBusy ? (
              <Button type="button" size="icon" className="shrink-0 rounded-lg" aria-label="Stop reply" onClick={() => abortRef.current?.abort()}>
                <Square className="size-4" />
              </Button>
            ) : (
              <Button type="submit" size="icon" className="shrink-0 rounded-lg" disabled={!input.trim() || responding} aria-label="Send message">
                <ArrowUp className="size-4" />
              </Button>
            )}
            </div>
            <p className="text-center text-xs text-muted-foreground">Pellux can make mistakes. Verify important information.</p>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Inline preview + content-type label so the user can confirm what was sent. */
function AttachmentGrid({
  files,
  onRemove,
  ocrPending = {},
}: {
  files: ChatAttachment[];
  onRemove?: (index: number) => void;
  ocrPending?: Record<string, boolean>;
}) {
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file, i) => {
        const pending = file.kind === "image" && ocrPending[file.dataUrl];
        const ocr = file.kind === "image" ? file.ocrText?.trim() : "";
        return (
          <li
            key={`${file.name}-${i}`}
            className="max-w-[300px] rounded-lg border border-border bg-background p-2"
          >
            <div className="flex items-center gap-2">
              {file.kind === "image" ? (
                <img
                  src={file.dataUrl}
                  alt={file.name}
                  className="size-10 shrink-0 rounded object-cover"
                />
              ) : (
                <span className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
                  <FileText className="size-4 text-muted-foreground" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate text-xs">{file.name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {file.mimeType}
                  {file.kind === "text" ? ` · ${file.text.length.toLocaleString()} chars` : ""}
                  {ocr ? ` · OCR ${ocr.length.toLocaleString()} chars` : ""}
                </span>
              </span>
              {onRemove && (
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  className="ml-auto shrink-0"
                  onClick={() => onRemove(i)}
                >
                  <X className="size-3.5 text-muted-foreground" />
                </button>
              )}
            </div>

            {pending && (
              <p className="mt-2 text-[11px] text-muted-foreground">Extracting text (OCR)…</p>
            )}
            {ocr && (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] text-muted-foreground">
                  Extracted text included in context
                </summary>
                <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-[11px]">
                  {ocr}
                </pre>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
