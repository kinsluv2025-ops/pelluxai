import { playSound } from "@/lib/sound-effects";
import { useEffect, useRef, useState } from "react";
import { useDraft } from "@/hooks/use-draft";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Brain, Copy, Palette, BarChart3, Code2, Download, FileText, Paperclip, Plus, RefreshCw, Square, Trash2, Pencil, X, Volume2, ArrowUp } from "lucide-react";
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
  generateImage,
  renameConversation,
  saveMessage,
  extractImageText,
} from "@/lib/app.functions";
import { TEXT_MODELS, DEFAULT_TEXT_MODEL } from "@/lib/ai/types";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TEXT_CHARS,
  type ChatAttachment,
} from "@/lib/validation";
import { ChatChart, parseChartSpec } from "@/components/chat-chart";
import { cn } from "@/lib/utils";
import { CodeBlock, CopyButton } from "@/components/code-block";
import { readChatStream } from "@/lib/chat-stream";

const DEEP_MODEL = "google/gemini-3.1-pro-preview";

/** Splits a leading <think>…</think> reasoning block from the answer. */
function splitThinking(content: string): { thinking: string | null; answer: string; open: boolean } {
  const m = content.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if (!m) return { thinking: null, answer: content, open: false };
  return { thinking: m[1]!.trim(), answer: content.slice(m[0].length), open: !m[2] };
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

const CREATE_MODES = [
  { id: "design", label: "Design", icon: Palette, hint: "Describe the design you want…", prompt: "A picture of this design is being generated and shown with your reply. Describe the design clearly: layout, rooms or sections, measurements, materials, colors and style. If it is a web/app UI, also include one complete self-contained HTML document in a ```html code block." },
  { id: "pdf", label: "PDF document", icon: FileText, hint: "Describe the document (report, invoice, CV…)…", prompt: "Write a complete, professional, print-ready document with clear headings, sections and tables in markdown. No chit-chat; the reply itself is the document (it will be exported to PDF)." },
  { id: "chart", label: "Chart", icon: BarChart3, hint: "Describe the data to chart…", prompt: "Present the data as a ```chart JSON block plus a markdown summary table." },
  { id: "code", label: "Code", icon: Code2, hint: "Describe what to code…", prompt: "Write complete, working code with brief setup steps." },
] as const;
type CreateModeId = (typeof CREATE_MODES)[number]["id"];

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
  const esc = m[1]!.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const shell = `<!doctype html><meta charset="utf-8"><title>Design preview</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${esc}"></iframe>`;
  const url = URL.createObjectURL(new Blob([shell], { type: "text/html" }));
  window.open(url, "_blank", "noopener");
  return true;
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

  const [model, setModel] = useState<string>(DEFAULT_TEXT_MODEL);
  const [createMode, setCreateMode] = useState<CreateModeId | null>(null);
  const activeMode = CREATE_MODES.find((m) => m.id === createMode);
  const [input, setInput] = useDraft(`chat:${c ?? "new"}`);
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const responding = busy || submitting;
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  // Keyed by image data URL while OCR extraction is in flight.
  const [ocrPending, setOcrPending] = useState<Record<string, boolean>>({});
  // Session record of what was actually sent with each message, for confirmation.
  const [sentAttachments, setSentAttachments] = useState<Record<string, ChatAttachment[]>>({});
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const conversations = useQuery({ queryKey: ["conversations"], queryFn: () => listConversations() });
  const messages = useQuery({
    queryKey: ["messages", c],
    queryFn: () => (c ? listMessages({ data: { conversationId: c } }) : Promise.resolve([])),
    enabled: Boolean(c),
  });

  const list = (messages.data ?? []) as UIMessage[];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [list.length, streaming, responding]);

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
        body: JSON.stringify({ conversationId, model, messages: history.map((m) => ({ role: m.role, content: m.content })), ...(files.length ? { attachments: files } : {}) }),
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
          const row = await saveMessage({ data: { conversationId, role: "assistant", content } });
          queryClient.setQueryData<UIMessage[]>(["messages", conversationId], current => [...(current ?? []), row as UIMessage]);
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

  /** Design mode: makes real pictures and posts them into the chat. */
  async function makeDesignImages(conversationId: string, typed: string) {
    try {
      const res = await generateImage({
        data: {
          prompt: `Professional high-quality design visual: ${typed}. Show it clearly, realistic 3D render or clean layout drawing as fits the request.`,
          count: 2,
        },
      });
      const urls = res.map((i) => i.url).filter(Boolean);
      if (!urls.length) return;
      await saveMessage({
        data: { conversationId, role: "assistant", content: `**Design pictures**\n\n${urls.map((u, i) => `![Design ${i + 1}](${u})`).join("\n\n")}` },
      });
      await queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
    } catch (error) {
      toast.error(error instanceof Error ? `Pictures could not be made: ${error.message}` : "Pictures could not be made.");
    }
  }

  async function send(text: string) {
    const typed = text.trim();
    if (!typed || responding) return;
    const content = activeMode ? `${typed}\n\n(${activeMode.label} mode: ${activeMode.prompt})` : typed;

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
    const designImages = createMode === "design" ? makeDesignImages(conversationId, typed) : null;
    await streamAnswer(conversationId, [...list, saved as UIMessage], files);
    if (designImages) await designImages;
    } catch (error) {
      if (!controller.signal.aborted) toast.error(error instanceof Error ? error.message : "Could not send your message.");
    } finally {
      setSubmitting(false);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function regenerate() {
    if (!c || responding) return;
    const lastAssistant = [...list].reverse().find((m) => m.role === "assistant");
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

  return (
    <div className="flex h-[calc(100vh-3.25rem-4rem)] md:h-screen">
      <div className="hidden w-64 shrink-0 flex-col border-r border-border bg-muted/30 lg:flex">
        <div className="p-3">
          <Button variant="outline" className="w-full justify-start gap-2 rounded-lg" onClick={() => navigate({ search: { c: undefined } })}>
            <Plus className="size-4" /> New chat
          </Button>
          <p className="mt-4 px-2 text-xs uppercase tracking-wider text-muted-foreground">Chats</p>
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
              <button
                className="min-w-0 flex-1 truncate text-left"
                onClick={() => navigate({ search: { c: conversation.id } })}
              >
                {conversation.title}
              </button>
              <button
                aria-label="Rename conversation"
                className="opacity-0 group-hover:opacity-100"
                onClick={async () => {
                  const title = window.prompt("Rename conversation", conversation.title);
                  if (!title) return;
                  await renameConversation({ data: { id: conversation.id, title } });
                  await queryClient.invalidateQueries({ queryKey: ["conversations"] });
                }}
              >
                <Pencil className="size-3.5 text-muted-foreground" />
              </button>
              <button
                aria-label="Delete conversation"
                className="opacity-0 group-hover:opacity-100"
                onClick={() => removeConversation.mutate(conversation.id)}
              >
                <Trash2 className="size-3.5 text-muted-foreground" />
              </button>
            </div>
          ))}
          {conversations.data?.length === 0 && (
            <p className="px-2 py-4 text-xs text-muted-foreground">No conversations yet.</p>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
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
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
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
          <div className="flex gap-2">
            {responding ? (
              <Button size="sm" variant="outline" onClick={() => abortRef.current?.abort()}>
                <Square className="size-4" /> Stop
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={regenerate} disabled={!c || !list.length}>
                <RefreshCw className="size-4" /> Regenerate
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6">
          {!c && !list.length && !responding && (
            <div className="mx-auto max-w-2xl py-16 text-center">
              <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-foreground">P</div>
              <h2 className="mb-2 text-2xl font-semibold">How can I help you today?</h2>
              <p className="text-sm text-muted-foreground">Ask anything. Upload files, use voice, or create designs, PDFs, charts and code.</p>
              <div className="mx-auto mt-8 grid max-w-lg grid-cols-2 gap-2">
                {CREATE_MODES.map((m) => (
                  <button key={m.id} type="button" onClick={() => setCreateMode(m.id)}
                    className="flex items-center gap-2 rounded-xl border border-border p-3 text-left text-sm hover:bg-accent">
                    <m.icon className="size-4 text-muted-foreground" /> {m.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mx-auto max-w-3xl space-y-4">
            {list.map((message) => (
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
                <div id={`msg-body-${message.id}`}><MessageBody content={message.content} /></div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <CopyButton text={message.content} label="Copy message" />
                  {message.role === "assistant" && (
                    <>
                      <Button type="button" size="sm" variant="ghost" aria-label="Read aloud" onClick={() => speak(message.content)}>
                        <Volume2 className="size-3.5" />
                      </Button>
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
            ))}

            {responding && !streaming && (
              <div role="status" aria-label="Pellux AI is preparing a reply" className="px-4 py-3">
                <p className="mb-2 text-xs text-muted-foreground">Pellux AI</p>
                <div className="flex h-6 items-center gap-3 text-sm text-muted-foreground">
                  <span aria-hidden="true" className="flex items-center gap-1">
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse [animation-delay:150ms]" />
                    <span className="size-2 rounded-full bg-foreground motion-safe:animate-pulse [animation-delay:300ms]" />
                  </span>
                  <span>Preparing a reply…</span>
                </div>
              </div>
            )}
            {streaming && (
              <article className="px-1 py-2">
                <p className="mb-2 text-xs text-muted-foreground">Pellux AI</p>
                <MessageBody content={streaming} />
              </article>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        <form
          className="p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <div className="mx-auto max-w-3xl space-y-2">
            {attachments.length > 0 && (
              <AttachmentGrid
                files={attachments}
                ocrPending={ocrPending}
                onRemove={(i) => setAttachments((c) => c.filter((_, j) => j !== i))}
              />
            )}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Create">
              {CREATE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={createMode === m.id}
                  onClick={() => setCreateMode(createMode === m.id ? null : m.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors",
                    createMode === m.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-accent",
                  )}
                >
                  <m.icon className="size-3.5" /> {m.label}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-1 rounded-3xl border border-border bg-muted/50 p-2 focus-within:border-ring">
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
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              aria-label="Attach files"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip className="size-4" />
            </Button>
            <VoiceInputButton onText={(t) => setInput((c) => (c.trim() ? `${c.trimEnd()} ${t}` : t))} />
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={activeMode?.hint ?? "Message Pellux AI…"}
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
            {responding ? (
              <Button type="button" size="icon" className="rounded-full" aria-label="Stop reply" onClick={() => abortRef.current?.abort()}>
                <Square className="size-4" />
              </Button>
            ) : (
              <Button type="submit" size="icon" className="rounded-full" disabled={!input.trim()} aria-label="Send message">
                <ArrowUp className="size-4" />
              </Button>
            )}
            </div>
            <p className="text-center text-xs text-muted-foreground">Pellux AI can make mistakes. Check important info.</p>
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
