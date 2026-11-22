import { playSound } from "@/lib/sound-effects";
import { openSandboxedTab } from "@/lib/sandboxed-tab";
import { useDraft } from "@/hooks/use-draft";
import { Maximize2, Minimize2, Square, Palette, MousePointerClick, X as XIcon } from "lucide-react";
import { detectBuildProject } from "@/lib/project-build-detect";
import { inlineLocalAssets } from "@/lib/inline-assets";
import { compileProject } from "@/lib/browser-compiler";
import { useEffect, useMemo, useRef, useState } from "react";
import { readPreviewStorage, updatePreviewStorage } from "@/lib/preview-storage";
import { DEMO_PREVIEW_PROJECT_IDS } from "@/lib/ghd-preview-demo";
import { MYNDELY_PREVIEW_PROJECT_ID } from "@/lib/myndely-preview";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { parseShortProjectId, shortProjectIdRange } from "@/lib/short-project-id";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  Code2,
  Eye,
  X,
  ExternalLink,
  FilePlus,
  Database,
  Loader2,
  Monitor,
  RotateCw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Wand2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { ChatAttachBar, type ChatAttachHandle } from "@/components/chat-attach-bar";

import { Button } from "@/components/ui/button";
import { Settings2, MessageSquare, SlidersHorizontal } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState } from "@/components/app-shell";
import { GithubExportDialog } from "@/components/github-export-dialog";
import { PublishProjectDialog } from "@/components/publish-project-dialog";
import { RepublishButton } from "@/components/republish-button";
import { ProjectSettingsDialog } from "@/components/project-settings-dialog";
import { ProjectSecretsButton } from "@/components/project-secrets-button";
import { AppDataExplorerButton } from "@/components/app-data-explorer-button";
import { AppDatabaseButton } from "@/components/app-database-button";
import { CloudBackendButton } from "@/components/cloud-backend-button";
import { ProjectUsersButton } from "@/components/project-users-button";
import { ProjectSecurityButton } from "@/components/project-security-button";
import { PreviewErrorsPanel } from "@/components/preview-errors-panel";
import { PreviewConsole, type ConsoleLine } from "@/components/preview-console";
import { BuildDiffPanel, type DiffFile } from "@/components/build-diff-panel";
import { fixHints } from "@/lib/error-hints";
import { escalatedFixPrompt, freeFixPrompt } from "@/lib/free-fix";
import { ImportGuideDialog } from "@/components/import-guide-dialog";
import { ProjectZipButton } from "@/components/project-zip-button";
import { ProjectMenuSheet } from "@/components/project-menu-sheet";
import {
  applyProjectChanges,
  cancelProjectBuild,
  deleteProjectFile,
  getFreeFixStatus,
  getProject,
  listProjectVersions,
  getLastBuildChanges,
  proposeProjectChanges,
  getBuildLiveText,
  restoreProjectVersion,
  saveProjectFile,
} from "@/lib/app.functions";
import { ProjectHistoryDialog } from "@/components/project-history-dialog";
import { BuildDetailsTimeline, type BuildRun, type BuildStep } from "@/components/build-details-timeline";
import { PlanDetails } from "@/components/plan-details";
import { askProjectQuestion, planProjectChanges, reviewBuildRequest, suggestNextSteps } from "@/lib/project-build.functions";
import { withAnswers, type BuildQuestion } from "@/lib/build-review";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isSafePath, normalizeProjectPath } from "@/lib/validation";
import { acknowledgeEditorSave, reconcileEditorDraft, type EditorDraft } from "@/lib/project-editor-draft";

const DEVICES = [
  { id: "desktop", label: "Desktop", icon: Monitor, width: "100%" },
  { id: "tablet", label: "Tablet", icon: Tablet, width: "768px" },
  { id: "mobile", label: "Mobile", icon: Smartphone, width: "375px" },
] as const;

const PHONES = [
  { id: "iphone-se", label: "iPhone SE", width: 375, height: 667 },
  { id: "iphone-15", label: "iPhone 15 / 16", width: 393, height: 852 },
  { id: "iphone-pro-max", label: "iPhone 16 Pro Max", width: 440, height: 956 },
  { id: "pixel-8", label: "Google Pixel 8", width: 412, height: 915 },
  { id: "galaxy-s24", label: "Samsung Galaxy S24", width: 360, height: 780 },
  { id: "galaxy-fold", label: "Galaxy Z Fold (folded)", width: 344, height: 882 },
  { id: "ipad-mini", label: "iPad mini", width: 744, height: 1133 },
  { id: "ipad-pro", label: "iPad Pro 12.9\"", width: 1024, height: 1366 },
] as const;

const MODES = [
  { id: "instant", label: "Build", desc: "Make changes directly" },
  { id: "chat", label: "Chat", desc: "Free — ask anything, explore ideas" },
  { id: "plan", label: "Plan", desc: "Detailed spec for complex builds" },
] as const;

export const Route = createFileRoute("/_authenticated/build/$id")({
  beforeLoad: async ({ params }) => {
    const prefix = parseShortProjectId(params.id);
    if (!prefix || typeof window === "undefined") return;
    const { supabase } = await import("@/integrations/supabase/client");
    const [lo, hi] = shortProjectIdRange(prefix);
    const { data } = await supabase.from("projects").select("id").gte("id", lo).lte("id", hi).limit(1).maybeSingle();
    if (data?.id) throw redirect({ to: "/build/$id", params: { id: data.id }, replace: true });
  },
  head: () => ({
    meta: [
      { title: "Project workspace — Pellux AI" },
      { name: "description", content: "Edit project files and build apps with AI." },
      { property: "og:title", content: "Project workspace — Pellux AI" },
      { property: "og:description", content: "Edit project files and build apps with AI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => <ErrorState message="This project could not be loaded." />,
  notFoundComponent: () => <ErrorState message="Project not found." />,
  component: ProjectWorkspace,
});

const ERROR_HOOK = `<script>(function(){function post(o){try{parent.postMessage(o,"*")}catch(e){}}function s(m){post({type:"pellux-preview-error",message:String(m)})}function fmt(a){return Array.prototype.map.call(a,function(x){if(typeof x==="string")return x;try{return JSON.stringify(x)}catch(e){return String(x)}}).join(" ")}["log","info","warn","error"].forEach(function(l){var o=console[l];console[l]=function(){post({type:"pellux-console",level:l,text:fmt(arguments).slice(0,2000)});return o.apply(console,arguments)}});window.addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data;if(!d||d.type!=="pellux-console-run")return;try{var r=(0,eval)(d.code);if(r&&typeof r.then==="function"){r.then(function(v){post({type:"pellux-console",level:"info",text:"← "+fmt([v])})},function(err){post({type:"pellux-console",level:"error",text:String(err)})})}else post({type:"pellux-console",level:"info",text:"← "+fmt([r])})}catch(err){post({type:"pellux-console",level:"error",text:String(err)})}});window.addEventListener("error",function(e){s((e.message||"Error")+(e.lineno?" (line "+e.lineno+")":""));post({type:"pellux-console",level:"error",text:e.message||"Error"})});var insp=false,box=null;function hl(el){if(!box){box=document.createElement("div");box.style.cssText="position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #3b82f6;background:rgba(59,130,246,.12);border-radius:4px;transition:all .05s"; (document.body||document.documentElement).appendChild(box)}var r=el.getBoundingClientRect();box.style.display="block";box.style.left=r.left+"px";box.style.top=r.top+"px";box.style.width=r.width+"px";box.style.height=r.height+"px"}function desc(el){var t=el.tagName.toLowerCase();var id=el.id?"#"+el.id:"";var c=(typeof el.className==="string"&&el.className.trim())?"."+el.className.trim().split(/\s+/).slice(0,3).join("."):"";var tx=(el.innerText||el.getAttribute("alt")||el.getAttribute("placeholder")||"").trim().replace(/\s+/g," ").slice(0,80);return{tag:t,selector:t+id+c,text:tx}}document.addEventListener("mouseover",function(e){if(insp&&e.target&&e.target.getBoundingClientRect)hl(e.target)},true);document.addEventListener("click",function(e){if(!insp)return;e.preventDefault();e.stopPropagation();post(Object.assign({type:"pellux-picked"},desc(e.target)))},true);window.addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data;if(d&&d.type==="pellux-inspect"){insp=!!d.on;document.documentElement.style.cursor=insp?"crosshair":"";if(!insp&&box)box.style.display="none"}});window.addEventListener("unhandledrejection",function(e){var r=e.reason;s("Unhandled promise: "+(r&&r.message?r.message:r))});})();</script>`;

function ErrorCard(props: {
  title: string;
  message: string;
  onFix: () => void;
  onEdit: () => void;
  onDismiss: () => void;
  onConnect?: () => void;
  busy: boolean;
}) {
  return (
    <div role="alert" className="space-y-2 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1 font-medium text-destructive">
          <AlertTriangle className="size-3.5" /> {props.title}
        </p>
        <button aria-label="Dismiss" onClick={props.onDismiss} className="text-muted-foreground hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>
      <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px]">{props.message}</pre>
      <div>
        <p className="font-medium">How to fix it</p>
        <ul className="ml-4 list-disc space-y-0.5 text-muted-foreground">
          {fixHints(props.message).map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={props.onFix} disabled={props.busy}>
          {props.busy ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Try to fix · Free
        </Button>
        {props.onConnect && (
          <Button size="sm" variant="outline" onClick={props.onConnect}>
            <Wand2 className="size-3.5" /> Connect to build
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={props.onEdit}>
          <Code2 className="size-3.5" /> Edit code
        </Button>
      </div>
    </div>
  );
}

function languageFor(path: string) {
  if (path.endsWith(".ts") || path.endsWith(".tsx")) return "typescript";
  if (path.endsWith(".js") || path.endsWith(".jsx")) return "javascript";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".css")) return "css";
  if (path.endsWith(".html")) return "html";
  if (path.endsWith(".md")) return "markdown";
  return "plaintext";
}

type Operation = {
  type: "CREATE_FILE" | "UPDATE_FILE" | "DELETE_FILE" | "RENAME_FILE";
  path: string;
  content?: string | undefined;
  newPath?: string | undefined;
};

function ProjectWorkspace() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();

  const project = useQuery({ queryKey: ["project", id], queryFn: () => getProject({ data: { id } }) });
  const [bgWatch, setBgWatch] = useState(0);
  const versions = useQuery({
    refetchInterval: () => (Date.now() < bgWatch ? 5000 : false),
    queryKey: ["project-versions", id],
    queryFn: () => listProjectVersions({ data: { projectId: id } }),
  });

  const files = useMemo(() => project.data?.files ?? [], [project.data]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [filesExpanded, setFilesExpanded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState("general");
  const [editorDraft, setEditorDraft] = useState<EditorDraft>({ path: null, content: "", baseline: "" });
  const draft = editorDraft.path === activePath ? editorDraft.content : "";
  const [instruction, setInstruction] = useDraft(`project-chat:${id}`);
  const [proposal, setProposal] = useState<{ summary: string; operations: Operation[] } | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [mobileTab, setMobileTab] = useState<"chat" | "canvas">("chat");
  const [inspecting, setInspecting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [chatFull, setChatFull] = useState(false);
  const [device, setDevice] = useState<(typeof DEVICES)[number]["id"] | "phone">("desktop");
  const [phoneId, setPhoneId] = useState<(typeof PHONES)[number]["id"]>("iphone-15");
  const phone = PHONES.find((p) => p.id === phoneId)!;
  const frameWidth = device === "phone" ? `${phone.width}px` : DEVICES.find((d) => d.id === device)!.width;
  const frameHeight = device === "phone" ? `${phone.height}px` : "calc(100vh - 220px)";
  const [reloadKey, setReloadKey] = useState(0);
  const previewRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!activePath && files.length) setActivePath(files[0]!.path);
  }, [files, activePath]);

  useEffect(() => {
    const file = files.find((f) => f.path === activePath);
    setEditorDraft((current) => reconcileEditorDraft(current, activePath, file?.content ?? ""));
  }, [activePath, files]);

  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([]);
  const [diffFiles, setDiffFiles] = useState<DiffFile[]>([]);
  const [diffVersionId, setDiffVersionId] = useState<string | null>(null);
  const diffTarget = diffVersionId ?? versions.data?.[0]?.id ?? null;
  const lastChanges = useQuery({
    queryKey: ["project-last-changes", id, diffTarget],
    queryFn: () => getLastBuildChanges({ data: diffTarget ? { projectId: id, versionId: diffTarget } : { projectId: id } }),
    enabled: !!versions.data,
  });
  const shownDiff: DiffFile[] = diffFiles.length && !diffVersionId ? diffFiles : (lastChanges.data?.files ?? []);
  const pastBuilds = (versions.data ?? []).map((v) => ({
    id: v.id,
    label: `v${v.version_number} · ${(v.description || "Build").slice(0, 40)} · ${new Date(v.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`,
  }));
  const dirty = !!activePath && editorDraft.path === activePath && editorDraft.content !== editorDraft.baseline;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== previewRef.current?.contentWindow) return;
      if (updatePreviewStorage(id, e.data)) return;
      const d = e.data as { type?: string; message?: string; level?: ConsoleLine["level"]; text?: string } | null;
      if (d?.type === "pellux-console" && typeof d.text === "string") {
        const line: ConsoleLine = { level: d.level ?? "log", text: d.text, at: Date.now() };
        setConsoleLines((prev) => [...prev, line].slice(-300));
        return;
      }
      if (d?.type === "pellux-picked") {
        const p = e.data as { tag?: string; selector?: string; text?: string };
        const label = `${p.selector ?? p.tag ?? "element"}${p.text ? ` ("${p.text}")` : ""}`;
        setPicked(label);
        setInspecting(false);
        setMobileTab("chat");
        setTimeout(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Change instruction"]')?.focus(), 50);
        return;
      }
      if (d?.type === "pellux-preview-error" && typeof d.message === "string") {
        const msg = d.message.slice(0, 500);
        setRuntimeErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg].slice(-10)));
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [id]);

  useEffect(() => { setRuntimeErrors([]); setConsoleLines([]); }, [reloadKey]);
  useEffect(() => {
    previewRef.current?.contentWindow?.postMessage({ type: "pellux-inspect", on: inspecting }, "*");
  }, [inspecting, reloadKey]);
  // Prefix the chosen element so every mode (Build, Chat, Plan) knows what to change.
  const withPicked = (t: string) => (picked ? `Change only this element on the page: ${picked}.
${t}` : t);


  const connectToBuild = (problem: string) => {
    setInstruction(`Fix this error:\n${problem.slice(0, 1500)}`);
    setMode((m) => (m === "plan" || m === "chat" ? "instant" : m));
    setPlan(null);
    setMobileTab("chat");
    setTimeout(() => {
      const el = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Change instruction"]');
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus();
    }, 50);
  };

  const openEditor = () => {
    setShowPreview(false);
    setMobileTab("canvas");
    if (!activePath && files[0]) setActivePath(files[0].path);
  };

  const save = useMutation({
    mutationFn: async (snapshot: { path: string; content: string; automatic: boolean }) => {
      return saveProjectFile({ data: { projectId: id, path: snapshot.path, content: snapshot.content } });
    },
    onSuccess: async (_result, snapshot) => {
      setEditorDraft((current) => acknowledgeEditorSave(current, snapshot));
      if (!snapshot.automatic) toast.success("Saved");
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
      setReloadKey((k) => k + 1);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save."),
  });
  const saveDraft = (automatic = false) => {
    if (activePath && dirty && !save.isPending) save.mutate({ path: activePath, content: draft, automatic });
  };

  // Auto-save code edits after a short pause so changes reach the preview without pressing Save.
  useEffect(() => {
    if (!dirty || save.isPending) return;
    const t = setTimeout(() => saveDraft(true), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty, activePath, save.isPending]);

  const removeFile = useMutation({
    mutationFn: (path: string) => deleteProjectFile({ data: { projectId: id, path } }),
    onSuccess: async () => {
      setActivePath(null);
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
    },
  });

  const [mode, setMode] = useState<"instant" | "chat" | "plan">("instant");
  const [chatLog, setChatLog] = useState<{ q: string; a: string }[]>([]);
  const attachRef = useRef<ChatAttachHandle>(null);
  const DEFAULT_SUGGESTIONS = ["Improve the home page design", "Fix layout on phone screens", "Add a contact form", "Show full logo"];
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const refreshSuggestions = (request: string, reply: string) => {
    void suggestNextSteps({ data: { projectId: id, request: request.slice(0, 4000), reply: reply.slice(0, 4000) } })
      .then((r) => { if (r.suggestions.length) setSuggestions(r.suggestions); })
      .catch(() => {});
  };
  const ask = useMutation({
    mutationFn: (q: string) =>
      askProjectQuestion({ data: { projectId: id, question: q, tier, ...(attachRef.current?.images().length ? { images: attachRef.current.images() } : {}) } }),
    onSuccess: (res, q) => {
      attachRef.current?.clear();
      if (!res.ok) {
        toast.error(res.error ?? "Could not answer.");
        return;
      }
      setChatLog((l) => [...l, { q, a: res.answer }]);
      refreshSuggestions(q, res.answer);
      setInstruction("");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not answer."),
  });
  const [tier, setTier] = useState<"fast" | "deep">("fast");
  const [plan, setPlan] = useState<string | null>(null);
  const [planOptions, setPlanOptions] = useState<{ title: string; summary: string; plan: string }[]>([]);
  const [pendingBuild, setPendingBuild] = useState(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  /** Only Build may edit files; Chat never does, Plan hands off to Build. */
  const enterBuild = () => {
    if (modeRef.current === "chat" || modeRef.current === "plan") {
      modeRef.current = "instant";
      setMode("instant");
    }
  };
  const [questions, setQuestions] = useState<{ text: string; approach: string; items: BuildQuestion[]; picks: Record<number, string> } | null>(null);
  const review = useMutation({
    mutationFn: (text: string) => reviewBuildRequest({ data: { projectId: id, instruction: withPicked(text) } }),
    onSuccess: (res, text) => {
      const items = [...(res.clear ? [] : res.questions)];
      if (!items.length) { propose.mutate({ text, approach: res.approach }); return; }
      setQuestions({ text, approach: res.approach, items, picks: {} });
    },
    onError: (_e, text) => propose.mutate(text),
  });
  /** Build from the typed box: a free review first, so unclear requests get questions before credits are spent. */
  const pendingShots = useRef<string[]>([]);
  const startBuild = () => {
    enterBuild();
    // Keep attached pictures while option questions are answered.
    pendingShots.current = attachRef.current?.images() ?? [];
    if (plan) { propose.mutate(undefined); return; }
    review.mutate(instruction);
  };
  const answerQuestions = () => {
    if (!questions) return;
    const answers = questions.items.map((q, i) => ({ question: q.question, answer: questions.picks[i] ?? q.options[0] ?? "" }));
    setQuestions(null);
    propose.mutate({ text: withAnswers(questions.text, answers), approach: questions.approach });
  };
  const [lastBuild, setLastBuild] = useState<{ summary: string; operations: Operation[] } | null>(null);

  const draftPlan = useMutation({
    mutationFn: (text?: string) => planProjectChanges({ data: { projectId: id, instruction: withPicked(text ?? instruction), tier } }),
    onSuccess: (res) => {
      if (!res.ok) { toast.error(res.error); return; }
      setPlanOptions(res.options ?? []);
      setPlan(res.plan);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not draft a plan."),
  });

  const [runs, setRuns] = useState<BuildRun[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  // Like Lovable: always show the latest message and build step.
  useEffect(() => {
    const t = setTimeout(() => chatEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }), 50);
    return () => clearTimeout(t);
  }, [runs, chatLog, mobileTab]);
  // Keep the build timeline across page changes; a build left running is marked as continuing on the server.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`pellux:runs:${id}`) ?? "[]") as BuildRun[];
      if (saved.some((r) => r.steps.some((x) => x.status === "running") && Date.now() - r.startedAt < 10 * 60_000)) setBgWatch(Date.now() + 5 * 60_000);
      if (saved.length) setRuns(saved.map((r) => r.steps.some((x) => x.status === "running")
        ? { ...r, notes: [...(r.notes ?? []), "You left while this was building. It kept going on Pellux's side, and finished changes are saved to your project."], steps: r.steps.map((x) => (x.status === "running" || x.status === "pending" ? { ...x, status: "done" as const } : x)) }
        : r));
    } catch { /* storage blocked */ }
  }, [id]);
  useEffect(() => {
    try { localStorage.setItem(`pellux:runs:${id}`, JSON.stringify(runs.slice(0, 20))); } catch { /* storage blocked */ }
  }, [id, runs]);
  const patchRun = (runId: string, fn: (r: BuildRun) => BuildRun) =>
    setRuns((all) => all.map((r) => (r.id === runId ? fn(r) : r)));

  const stopRef = useRef<AbortController | null>(null);
  const activeBuildRef = useRef<string | null>(null);
  const stopBuild = useMutation({
    mutationFn: async () => {
      const buildId = activeBuildRef.current;
      if (!buildId) return;
      const result = await cancelProjectBuild({ data: { projectId: id, buildId } });
      if (result.cancelled) {
        stopRef.current?.abort();
        setBgWatch(0);
        void queryClient.invalidateQueries({ queryKey: ["profile"] });
      } else toast.info("This build already finished. Its saved version is available in History.");
    },
    onError: () => toast.error("Could not stop the build. Please try Stop again."),
  });
  const propose = useMutation({
    mutationFn: async (override?: string | { text: string; freeFix?: true; escalate?: true; approach?: string }) => {
      const escalate = typeof override === "object" && override !== null && override.escalate === true;
      const freeFix = typeof override === "object" && override !== null && override.freeFix === true;
      const approach = typeof override === "object" && override !== null ? override.approach : undefined;
      let text = typeof override === "string" ? override : typeof override === "object" && override !== null ? override.text : instruction;
      if (typeof override !== "string") { text = withPicked(text); setPicked(null); }
      // Pictures go straight to the builder with the text, like a chat message.
      const shots = pendingShots.current.length ? pendingShots.current : attachRef.current?.images() ?? [];
      pendingShots.current = [];
      attachRef.current?.clear();
      if (modeRef.current === "chat") throw new Error("Chat mode never changes files. Switch to Build to make changes.");
      setBuildError(null);
      const runId = crypto.randomUUID();
      activeBuildRef.current = runId;
      const willApply = true;
      setRuns((all): BuildRun[] => [
        {
          id: runId,
          prompt: (shots.length ? `🖼 ${shots.length} picture(s) · ` : "") + text.slice(0, 120),
          tier,
          startedAt: Date.now(),
          notes: [...(approach ? [approach] : []), `I'll look through your project files first so I understand how it's built, then make the changes.`],
          steps: [
            { label: "Reading project files", status: "running" as const },
            { label: tier === "deep" ? "Thinking deeply & writing changes" : "Writing changes", status: "pending" as const },
            { label: "Applying to files", status: "pending" as const },
          ],
        },
        ...all,
      ].slice(0, 20));
      const setStep = (i: number, s: Partial<BuildStep>) =>
        patchRun(runId, (r) => ({ ...r, steps: r.steps.map((x, j) => (j === i ? { ...x, ...s } : x)) }));
      const note = (n: string) => patchRun(runId, (r) => ({ ...r, notes: [...(r.notes ?? []), n] }));
      const t0 = Date.now();
      // Reading is quick and happens server-side; mark it after a beat so the timeline moves.
      const stepTimer = setTimeout(() => setStep(1, { status: "running" }), 300);
      const liveNotes = ["Reading how your project is put together…", "Working out which files need to change…", "Writing the new code now…", "Still writing — bigger changes take a little longer…", "Checking the changes fit together…"];
      let li = 0;
      let streaming = false;
      const ticker = setInterval(() => { if (!streaming && li < liveNotes.length) note(liveNotes[li++]!); }, 6000);
      // Show what the AI is writing as it writes it.
      const livePoll = setInterval(() => {
        void getBuildLiveText({ data: { projectId: id, buildId: runId } }).then((l) => {
          if (!l.text || activeBuildRef.current !== runId) return;
          if (!streaming) { streaming = true; setStep(1, { status: "running" }); }
          patchRun(runId, (r) => ({ ...r, live: l.text }));
        }, () => {});
      }, 1200);
      let data;
      const ctl = new AbortController();
      stopRef.current = ctl;
      setBgWatch(Date.now() + 5 * 60_000);
      try {
        data = await proposeProjectChanges({
          signal: ctl.signal,
          data: escalate
            ? { projectId: id, buildId: runId, instruction: text, tier: "deep", escalate: true, autoApply: willApply }
            : freeFix
            ? { projectId: id, buildId: runId, instruction: text, tier: "fast", freeFix: true, autoApply: willApply }
            : plan ? { projectId: id, buildId: runId, instruction: text, tier, plan, autoApply: willApply, ...(shots.length ? { images: shots } : {}) } : { projectId: id, buildId: runId, instruction: text, tier, autoApply: willApply, ...(shots.length ? { images: shots } : {}) },
        });
      } catch (e) {
        clearInterval(ticker);
        setStep(0, { status: "done" });
        if (ctl.signal.aborted) {
          setStep(1, { status: "error", ms: Date.now() - t0, detail: "Stopped" });
          setStep(2, { status: "error", detail: "Stopped" });
          note("You stopped this build. No changes were saved and the held credits were returned.");
          throw new Error("Build stopped.");
        }
        setStep(1, { status: "error", ms: Date.now() - t0 });
        throw e;
      } finally {
        clearTimeout(stepTimer);
        clearInterval(ticker);
        clearInterval(livePoll);
        activeBuildRef.current = null;
        stopRef.current = null;
      }
      clearInterval(ticker);
      const t1 = Date.now();
      setStep(0, { status: "done", ms: 300, detail: `${data.filesRead ?? 0} file(s) read` });
      setStep(1, data.ok
        ? { status: "done", ms: t1 - t0 - 300, detail: `${data.operations.length} change(s) proposed` }
        : { status: "error", ms: t1 - t0 - 300, detail: data.error ?? undefined });
      patchRun(runId, (r) => ({ ...r, creditsSpent: data.creditsSpent ?? 0, balanceAfter: data.balanceAfter ?? null, files: data.operations.map((o) => `${o.type.replace("_FILE", "").toLowerCase()} ${o.path}`) }));
      if (data.ok) {
        note(`Read ${data.filesRead ?? 0} file(s). ${data.operations.length ? `I'm changing ${data.operations.length} file(s): ${data.operations.slice(0, 4).map((o) => o.path.split("/").pop()).join(", ")}${data.operations.length > 4 ? "…" : ""}.` : "No changes look necessary."}`);
        patchRun(runId, (r) => ({ ...r, ...(data.summary ? { summary: data.summary } : {}) }));
      } else note(`I hit a problem: ${data.error ?? "the build could not finish."}`);
      setPlan(null);
      if (!data.ok || !data.operations.length) {
        if (data.ok) setStep(2, { status: "done", detail: "No changes needed" });
        return { data, applied: false };
      }
      setStep(2, { status: "running" });
      try {
        if (!(data as { applied?: boolean }).applied) await applyProjectChanges({
          data: {
            projectId: id,
            operations: data.operations,
            description: `AI build: ${text}`.slice(0, 200),
          },
        });
      } catch (e) {
        setStep(2, { status: "error", ms: Date.now() - t1 });
        throw e;
      }
      setStep(2, { status: "done", ms: Date.now() - t1, detail: "Saved as a new version" });
      note("Changes are saved as a new version and the preview is refreshing.");
      return { data, applied: true };
    },
    onSuccess: async ({ data, applied }) => {
      void queryClient.invalidateQueries({ queryKey: ["free-fix-status"] });
      if (!data.ok) {
        setBuildError(data.error);
        return;
      }
      if (!data.operations.length) {
        toast.info("No file changes were needed.");
        playSound("success");
        return;
      }
      const result = data as { summary: string; operations: Operation[] };
      refreshSuggestions(instruction, result.summary);
      if (applied) {
        setLastBuild(result);
        setDiffFiles(
          result.operations.map((op) => {
            const before = files.find((f) => f.path === op.path)?.content ?? "";
            const after = op.type === "DELETE_FILE" ? "" : op.type === "RENAME_FILE" ? before : (op.content ?? "");
            return { path: op.type === "RENAME_FILE" && op.newPath ? `${op.path} → ${op.newPath}` : op.path, before, after, type: op.type };
          }),
        );
        setInstruction("");
        setRuntimeErrors([]);
        toast.success(`Built — ${result.operations.length} file(s) changed`);
        playSound("success");
        await queryClient.invalidateQueries({ queryKey: ["project", id] });
        await queryClient.invalidateQueries({ queryKey: ["project-versions", id] });
        setReloadKey((k) => k + 1);
      } else {
        setProposal(result);
      }
    },
    onError: (error) => setBuildError(error instanceof Error && error.message === "Build stopped." ? null : error instanceof Error ? error.message : "Could not build changes."),
  });

  useEffect(() => {
    if (pendingBuild && plan) {
      setPendingBuild(false);
      enterBuild();
      propose.mutate(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingBuild, plan]);

  const freeFix = useQuery({ queryKey: ["free-fix-status"], queryFn: () => getFreeFixStatus() });
  const freeLeft = freeFix.data?.left ?? null;
  /** "Try to fix": free while the daily allowance lasts, otherwise a normal Fast build. */
  const fixWithAi = (problem: string, kind: "error" | "security" = "error") => {
    const text = freeFixPrompt(kind, problem);
    setInstruction(text);
    enterBuild();
    propose.mutate({ text, freeFix: true });
  };
  /** Same issue still there after 3 tries: send it to the Lovable AI key with the strongest model. */
  const fixWithLovable = (problem: string, tries: number) => {
    const text = escalatedFixPrompt(problem, tries);
    setInstruction(text);
    enterBuild();
    propose.mutate({ text, escalate: true });
  };

  const apply = useMutation({
    mutationFn: () =>
      applyProjectChanges({
        data: { projectId: id, operations: proposal!.operations, description: instruction },
      }),
    onSuccess: async () => {
      setProposal(null);
      setInstruction("");
      toast.success("Changes applied");
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
      await queryClient.invalidateQueries({ queryKey: ["project-versions", id] });
    },
  });

  const restore = useMutation({
    mutationFn: (versionId: string) => restoreProjectVersion({ data: { projectId: id, versionId } }),
    onSuccess: async () => {
      toast.success("Version restored");
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
      await queryClient.invalidateQueries({ queryKey: ["project-versions", id] });
      setReloadKey((k) => k + 1);
    },
  });

  const indexHtml = files.find((f) => f.path === "index.html");
  const needsBuild = detectBuildProject(files);
  const compiled = useMemo(
    () => (needsBuild === "React" ? compileProject(files, { storage: readPreviewStorage(id), ghdDemo: DEMO_PREVIEW_PROJECT_IDS.has(id), myndelyDemo: id === MYNDELY_PREVIEW_PROJECT_ID }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, needsBuild, files, reloadKey],
  );
  const previewHtml = useMemo(
    () => (compiled && "html" in compiled ? compiled.html : inlineLocalAssets(indexHtml?.content ?? "", files)),
    [compiled, indexHtml?.content, files],
  );

  // Self-heal: if a build we just applied breaks the preview, try one automatic fix.
  const autoFixArmed = useRef(false);
  const autoFixing = useRef(false);
  useEffect(() => {
    if (!lastBuild) return;
    // A build made by the auto-fix itself never re-arms, so it can't loop.
    autoFixArmed.current = !autoFixing.current;
    autoFixing.current = false;
  }, [lastBuild]);
  useEffect(() => {
    if (!autoFixArmed.current || propose.isPending || !compiled || !("error" in compiled)) return;
    autoFixArmed.current = false;
    autoFixing.current = true;
    toast.info("Preview broke after the build — Pellux is fixing it automatically…");
    fixWithAi(`The preview failed to compile after the last change: ${compiled.error}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled, propose.isPending]);

  return (
    <div className="mx-auto max-w-[1600px] p-3 pb-20 lg:p-4 lg:pb-20">
      <div className="sticky top-0 z-30 mb-3 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card bg-gradient-to-br from-card to-primary/10 px-4 py-3 shadow-sm">
        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold tracking-tight sm:text-lg">{project.data?.project.name ?? "Project"}</h1>
          <p className="truncate text-xs text-muted-foreground">
            {project.data?.project.description ?? "Describe a change, watch it build live."}
          </p>
        </div>
        <div className="flex shrink-0 rounded-full border border-border bg-background/80 p-1 text-xs shadow-inner lg:hidden" role="group" aria-label="Panel">
          {(["chat", "canvas"] as const).map((t) => (
            <button
              key={t}
              aria-label={t === "chat" ? "Chat" : "Preview & code"}
              title={t === "chat" ? "Chat" : "Preview & code"}
              className={cn("flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium transition-colors", mobileTab === t ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground")}
              onClick={() => setMobileTab(t)}
            >
              {t === "chat" ? <><MessageSquare className="size-4" /> Chat</> : <><Eye className="size-4" /> Preview</>}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div
          className={cn(
            "min-w-0 gap-4 lg:order-2 lg:grid",
            mobileTab === "canvas" ? "grid" : "hidden",
            !(showPreview && indexHtml) && "lg:grid-cols-[220px_minmax(0,1fr)]",
          )}
        >
        <aside aria-label="Project files" className={cn("min-w-0 self-start rounded-lg border border-border bg-card p-2", showPreview && indexHtml && "hidden")}>
          <div className="flex items-center justify-between px-2 py-1">
            <Button
              variant="ghost"
              size="sm"
              className="min-w-0 flex-1 justify-start px-0 lg:hidden"
              aria-expanded={filesExpanded}
              aria-controls="project-file-list"
              onClick={() => setFilesExpanded((expanded) => !expanded)}
            >
              <Code2 className="size-4" /> Files ({files.length})
              <ChevronDown className={cn("ml-auto transition-transform", filesExpanded && "rotate-180")} />
            </Button>
            <span className="hidden text-xs font-medium uppercase text-muted-foreground lg:block">Files</span>
            <Button
              variant="ghost"
              size="icon"
              className="ml-2 shrink-0"
              aria-label="New file"
              title="New file"
              onClick={async () => {
                const raw = window.prompt("New file path", "index.html");
                if (raw === null) return;
                // Spaces and stray slashes are cleaned up instead of rejected.
                const path = normalizeProjectPath(raw);
                if (!isSafePath(path)) {
                  toast.error("Enter a file name like index.html or src/app.js.");
                  return;
                }
                if (path !== raw.trim()) toast.message(`Saved as ${path}`);
                try {
                  await saveProjectFile({ data: { projectId: id, path, content: "" } });
                  await queryClient.invalidateQueries({ queryKey: ["project", id] });
                  setActivePath(path);
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Could not create the file.");
                }
              }}
            >
              <FilePlus className="size-4" />
            </Button>
          </div>
          <p className="truncate px-2 pb-1 text-xs text-muted-foreground lg:hidden" title={activePath ?? undefined}>
            {activePath ?? "No file selected"}
          </p>
          <ul id="project-file-list" className={cn("max-h-64 space-y-0.5 overflow-y-auto overscroll-contain lg:block lg:max-h-none lg:overflow-visible", !filesExpanded && "hidden")}>
            {files.map((file) => (
              <li key={file.id} className="group flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "min-w-0 flex-1 justify-start px-2 text-left text-xs",
                    file.path === activePath && "bg-accent",
                  )}
                  title={file.path}
                  onClick={() => { setActivePath(file.path); setFilesExpanded(false); }}
                >
                  <span className="truncate">{file.path}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${file.path}`}
                  title={`Delete ${file.path}`}
                  className="size-8 shrink-0 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
                  onClick={() => {
                    if (window.confirm(`Delete ${file.path}?`)) removeFile.mutate(file.path);
                  }}
                >
                  <Trash2 className="size-3.5 text-muted-foreground" />
                </Button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="min-w-0 space-y-3">
          {toolsOpen && (
            <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-border bg-card p-1.5 shadow-sm">
              <GithubExportDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
              <PublishProjectDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
              <ImportGuideDialog iconOnly />
            </div>
          )}
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-1.5 shadow-sm">
            <p className="hidden max-w-40 truncate px-2 font-mono text-xs text-muted-foreground sm:block">{activePath ?? "No file selected"}</p>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto sm:justify-end [&::-webkit-scrollbar]:hidden">
              <RepublishButton projectId={id} />
              <ProjectZipButton name={project.data?.project.name ?? "project"} files={files} />
              <ProjectHistoryDialog versions={versions.data ?? []} restoring={restore.isPending} onRestore={(v) => restore.mutate(v)} open={historyOpen} onOpenChange={setHistoryOpen} />
              <ProjectSecretsButton projectId={id} />
              <AppDataExplorerButton projectId={id} />
              <AppDatabaseButton projectId={id} />
              <CloudBackendButton projectId={id} />
              <Button variant="outline" size="icon" aria-label="Settings" title="Settings" aria-expanded={toolsOpen} onClick={() => setToolsOpen((v) => !v)}>
                <Settings2 className="size-4" />
              </Button>
              <ProjectSettingsDialog
                projectId={id}
                projectName={project.data?.project.name ?? "project"}
                projectDescription={project.data?.project.description}
                projectIconUrl={project.data?.project.icon_url}
                open={settingsOpen}
                onOpenChange={setSettingsOpen}
                tab={settingsTab}
                onTabChange={setSettingsTab}
              />
              {indexHtml && (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={showPreview ? "Edit code" : "View preview"}
                  title={showPreview ? "Edit code" : "View preview"}
                  aria-pressed={!showPreview}
                  onClick={() => setShowPreview((v) => !v)}
                >
                  {showPreview ? <Code2 className="size-4" /> : <Eye className="size-4" />}
                </Button>
              )}
              <span
                className={cn(
                  "flex items-center gap-1 self-center whitespace-nowrap text-[11px]",
                  dirty ? "text-amber-500" : "text-emerald-500",
                )}
                aria-live="polite"
              >
                {save.isPending ? "…" : dirty ? "●" : "✓"}
              </span>
              <Button size="icon" aria-label="Save" title="Save" onClick={() => saveDraft()} disabled={!activePath || save.isPending || !dirty}>
                <Save className="size-4" />
              </Button>
            </div>
          </div>

          {showPreview && indexHtml ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-1 rounded-full border border-border bg-card p-1 shadow-sm">
                {DEVICES.map((d) => (
                  <button
                    key={d.id}
                    aria-label={d.label}
                    title={d.label}
                    className={cn("rounded-full p-1.5 text-muted-foreground transition-colors hover:text-foreground", device === d.id && "bg-primary text-primary-foreground hover:text-primary-foreground")}
                    onClick={() => setDevice(d.id)}
                  >
                    <d.icon className="size-4" />
                  </button>
                ))}
                <select
                  aria-label="Phone model"
                  value={device === "phone" ? phoneId : ""}
                  onChange={(e) => {
                    setPhoneId(e.target.value as typeof phoneId);
                    setDevice("phone");
                  }}
                  className={cn("min-w-0 flex-1 rounded-full border border-border bg-background px-2 py-1 text-xs sm:flex-none", device === "phone" && "border-primary")}
                >
                  <option value="" disabled>iPhone / Android…</option>
                  {PHONES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.width}×{p.height})
                    </option>
                  ))}
                </select>
                <span className="mx-1 h-4 w-px bg-border" />
                <button
                  aria-label="Redesign this page"
                  title="Redesign — get 3 looks to pick from"
                  disabled={draftPlan.isPending || propose.isPending}
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
                  onClick={() => {
                    const text = "Redesign the visual look of the main page. Offer exactly 3 clearly different design directions (for example: bold modern, minimal clean, warm playful). Each option must describe its colors, fonts, layout and mood. Keep all existing content, features and behavior the same — only change the look.";
                    setInstruction(text);
                    setMode("plan");
                    setPlan(null);
                    setPlanOptions([]);
                    setMobileTab("chat");
                    draftPlan.mutate(text);
                    toast.info("Creating 3 design options…");
                  }}
                >
                  {draftPlan.isPending ? <Loader2 className="size-4 animate-spin" /> : <Palette className="size-4" />}
                </button>
                <button aria-label="Select an element to edit" title="Click an element in the preview to edit it" className={cn("rounded-full p-1.5 hover:bg-accent hover:text-foreground", inspecting ? "bg-primary text-primary-foreground" : "text-muted-foreground")} onClick={() => { setShowPreview(true); setInspecting((v) => !v); }}>
                  <MousePointerClick className="size-4" />
                </button>
                <button aria-label="Reload preview" title="Reload" className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={() => setReloadKey((k) => k + 1)}>
                  <RotateCw className="size-4" />
                </button>
                <button
                  aria-label="Open in new tab"
                  title="Open in new tab"
                  className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => {
                    openSandboxedTab(previewHtml);
                  }}
                >
                  <ExternalLink className="size-4" />
                </button>
              </div>
              {needsBuild && (compiled && "html" in compiled ? (
                <div role="status" className="flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-3 py-1.5 text-[11px] text-muted-foreground"><span className="size-1.5 shrink-0 rounded-full bg-primary" />
                  {id === MYNDELY_PREVIEW_PROJECT_ID ? "Myndely preview · Temporary profile and messages · No real broadcasts or payments" : DEMO_PREVIEW_PROJECT_IDS.has(id) ? "Demo preview · Sample balances only · No real trades" : "Compiled in your browser by Pellux — no build step needed."}
                </div>
              ) : (
                <div role="status" className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm">
                  <p className="font-medium">This {needsBuild} project can't be previewed yet.</p>
                  <p className="mt-1 text-muted-foreground">
                    {compiled && "error" in compiled
                      ? compiled.error
                      : <>It needs a build step. Run <code className="rounded bg-muted px-1">npm run build</code> and import the <code className="rounded bg-muted px-1">dist</code> folder.</>}
                  </p>
                  {compiled && "error" in compiled && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => fixWithAi(`The preview failed to compile: ${compiled.error}`)} disabled={propose.isPending}>
                        <Wand2 className="size-3.5" /> Try to fix · Free
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => connectToBuild(`The preview failed to compile: ${compiled.error}`)}>
                        Connect to build
                      </Button>
                    </div>
                  )}
                </div>
              ))}
              <PreviewErrorsPanel
                errors={runtimeErrors}
                busy={propose.isPending}
                freeLeft={freeLeft}
                onFix={(e) => fixWithAi(`The preview shows this JavaScript error:\n${e}`)}
                onFixAll={() => fixWithAi(`The preview shows these JavaScript errors:\n${runtimeErrors.slice(-5).map((e, i) => `${i + 1}. ${e}`).join("\n")}\nFix every one of them.`)}
                onDismiss={(e) => setRuntimeErrors((all) => all.filter((x) => x !== e))}
                onDismissAll={() => setRuntimeErrors([])}
              />
              <PreviewConsole
                lines={consoleLines}
                onClear={() => setConsoleLines([])}
                onRun={(code) => {
                  setConsoleLines((p) => [...p, { level: "log" as const, text: `› ${code}`, at: Date.now() }].slice(-300));
                  previewRef.current?.contentWindow?.postMessage({ type: "pellux-console-run", code }, "*");
                }}
              />
              <BuildDiffPanel files={shownDiff} builds={pastBuilds} selectedId={diffTarget} loading={lastChanges.isFetching && !(diffFiles.length && !diffVersionId)}
                onSelect={(v) => { setDiffVersionId(v === versions.data?.[0]?.id ? null : v); setDiffFiles([]); }} />
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
                <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
                  <span className="flex gap-1"><span className="size-2.5 rounded-full bg-destructive/70" /><span className="size-2.5 rounded-full bg-primary/50" /><span className="size-2.5 rounded-full bg-muted-foreground/40" /></span>
                  <span className="min-w-0 flex-1 truncate rounded-full bg-background px-3 py-0.5 text-center text-[11px] text-muted-foreground">{project.data?.project.name ?? "preview"}</span>
                </div>
              <div className="flex justify-center overflow-auto bg-muted/30 p-3">
                <iframe
                  ref={previewRef}
                  key={reloadKey}
                  title="Project preview"
                  allow="camera; microphone; autoplay; display-capture; fullscreen"
                  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={ERROR_HOOK + previewHtml}
                  style={{ width: frameWidth, height: frameHeight, maxWidth: "100%" }}
                  className={cn(
                    "shrink-0 bg-background",
                    device === "phone" ? "rounded-[2rem] border-[10px] border-foreground/80 shadow-xl" : "rounded-lg",
                    device === "tablet" || device === "mobile" ? "border border-border shadow-lg" : "",
                  )}
                />
              </div>
              </div>
            </div>
          ) : (
            <div
              className="overflow-hidden rounded-2xl border border-border shadow-lg"
              onKeyDownCapture={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                  e.preventDefault();
                  saveDraft();
                }
              }}
            >
              <Editor
                height="520px"
                theme="vs-dark"
                language={languageFor(activePath ?? "")}
                value={draft}
                onChange={(value) => setEditorDraft((current) => ({ ...current, content: value ?? "" }))}
                options={{ minimap: { enabled: false }, fontSize: 13 }}
              />
            </div>
          )}
          {!showPreview && <p className="text-[11px] text-muted-foreground">Tip: press Ctrl+S (⌘S on Mac) to save.</p>}
        </section>
        </div>

        <aside className={cn("space-y-4 lg:order-1 lg:block lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto", mobileTab === "chat" ? "block" : "hidden", chatFull && "fixed inset-0 z-50 !block overflow-y-auto bg-background p-3 sm:p-6 lg:!fixed lg:!inset-0 lg:!top-0 lg:!max-h-none [&>*]:mx-auto [&>*]:max-w-3xl")}>
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4">
            <div className="flex justify-end"><button type="button" onClick={() => setChatFull((v) => !v)} aria-label={chatFull ? "Exit full screen" : "Full screen chat"} title={chatFull ? "Exit full screen" : "Full screen chat"} className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">{chatFull ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button></div>
            <div className="order-last sticky bottom-16 z-10 space-y-3 border-t border-border bg-card pt-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex w-full items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm transition-colors hover:border-primary/50" aria-label="Mode">
                  <span className="font-medium">{MODES.find((x) => x.id === mode)!.label}</span>
                  <span className="text-[11px] text-muted-foreground">{MODES.find((x) => x.id === mode)!.desc} ▾</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72">
                <DropdownMenuLabel className="text-base">Mode</DropdownMenuLabel>
                {MODES.map((m) => (
                  <DropdownMenuItem
                    key={m.id}
                    className="flex items-start gap-2 py-2"
                    onSelect={() => {
                      setMode(m.id);
                      setPlan(null);
                    }}
                  >
                    <span className="w-4 pt-0.5">{mode === m.id ? "✓" : ""}</span>
                    <span>
                      <span className="block font-medium">{m.label}</span>
                      <span className="block text-xs text-muted-foreground">{m.desc}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="grid grid-cols-2 gap-1 text-[11px]" role="group" aria-label="AI speed">
              <button
                className={cn("flex items-center justify-center gap-1 rounded-full border border-border py-1.5 transition-colors", tier === "fast" && "border-primary bg-primary/10")}
                onClick={() => setTier("fast")}
                aria-label="Fast" title="Fast"
              >
                <Zap className="size-4" />
              </button>
              <button
                className={cn("flex items-center justify-center gap-1 rounded-full border border-border py-1.5 transition-colors", tier === "deep" && "border-primary bg-primary/10")}
                onClick={() => setTier("deep")}
                aria-label="Deep thinking" title="Deep thinking"
              >
                <Brain className="size-4" />
              </button>
            </div>
            {!propose.isPending && (
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" aria-label="Suggestions">
                {suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => setInstruction(s)}
                    className="shrink-0 rounded-full border border-border bg-background px-3 py-1.5 text-xs transition-colors hover:border-primary/50">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {picked && (
              <div className="flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs">
                <MousePointerClick className="size-3.5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate">Editing: {picked}</span>
                <button type="button" aria-label="Clear selected element" onClick={() => setPicked(null)} className="rounded-full p-0.5 hover:bg-accent"><XIcon className="size-3" /></button>
              </div>
            )}
            {inspecting && <p className="text-xs text-primary">Tap any part of the preview to select it…</p>}
            <Textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && instruction.trim() && (e.preventDefault(), true))
                  mode === "chat" ? ask.mutate(withPicked(instruction)) : mode === "plan" && !plan ? draftPlan.mutate(undefined) : startBuild();
              }}
              placeholder="Add a dark mode toggle to the header"
              aria-label="Change instruction"
              className="min-h-28 resize-none rounded-2xl border-primary/30 bg-background text-sm shadow-inner focus-visible:ring-primary"
            />
            <ChatAttachBar ref={attachRef} onTranscript={(t) => setInstruction((v) => (v ? v + " " : "") + t)} actions={[
              { label: "Select element", icon: MousePointerClick, onSelect: () => { setShowPreview(true); setInspecting(true); } },
              { label: "Reference a file", icon: FilePlus, onSelect: () => { const f = window.prompt("File to mention", activePath ?? "src/"); if (f) setInstruction((v) => (v ? v + " " : "") + "@" + f.trim() + " "); } },
              { label: "Add database & backend", icon: Database, onSelect: () => setInstruction((v) => (v ? v + "\n" : "") + "Add a database to save this app's data, with sign-in so each user sees their own records.") },
              { label: "Project settings", icon: Settings2, onSelect: () => setSettingsOpen(true) },
            ]} />
            {mode === "chat" ? (
              <Button size="sm" className="w-full rounded-full" aria-label="Ask Pellux (free)" title="Ask Pellux (free)" onClick={() => ask.mutate(withPicked(instruction))} disabled={ask.isPending || !instruction.trim()}>
                {ask.isPending ? <Loader2 className="size-4 animate-spin" /> : <Brain className="size-4" />}
                Ask
              </Button>
            ) : mode === "plan" && !plan ? (
              <Button
                size="sm"
                className="w-full rounded-full"
                aria-label="Make a plan" title="Make a plan"
                onClick={() => draftPlan.mutate(undefined)}
                disabled={draftPlan.isPending || !instruction.trim()}
              >
                {draftPlan.isPending ? <Loader2 className="size-4 animate-spin" /> : <Brain className="size-4" />}
                {draftPlan.isPending ? "Planning…" : "Make a plan"}
              </Button>
            ) : (
              propose.isPending ? (
              <Button size="sm" variant="destructive" className="w-full rounded-full" aria-label="Stop build" title="Stop build" disabled={stopBuild.isPending} onClick={() => stopBuild.mutate()}>
                <Square className="size-4 fill-current" /> {stopBuild.isPending ? "Stopping…" : "Stop building"}
              </Button>
              ) : (
              <Button
                size="sm"
                className="w-full rounded-full shadow-md"
                aria-label={plan ? "Approve & build" : "Build changes"}
                title={plan ? "Approve & build" : "Build changes"}
                onClick={startBuild}
                disabled={propose.isPending || review.isPending || !instruction.trim()}
              >
                {propose.isPending || review.isPending ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                {plan ? "Approve & build" : "Build"}
              </Button>
              )
            )}
            {review.isPending && (
              <p className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Reading your request to make sure I understand it…</p>
            )}
            </div>
            {questions && (
              <div className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-3 text-xs">
                {questions.approach && <p className="text-muted-foreground">{questions.approach}</p>}
                <p className="font-medium">A few quick questions before I build:</p>
                {questions.items.map((q, i) => (
                  <div key={i} className="space-y-1.5">
                    <p>{q.question}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {q.options.map((o) => {
                        const on = (questions.picks[i] ?? q.options[0]) === o;
                        return (
                          <button key={o} type="button" onClick={() => setQuestions((v) => v && { ...v, picks: { ...v.picks, [i]: o } })}
                            className={cn("rounded-full border px-2.5 py-1 transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50")}>
                            {o}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="flex gap-2">
                  <Button size="sm" onClick={answerQuestions} disabled={propose.isPending}><Wand2 className="size-4" /> Build with these answers</Button>
                  <Button size="sm" variant="ghost" onClick={() => { pendingShots.current = []; setQuestions(null); }}>Cancel</Button>
                </div>
              </div>
            )}
            {chatLog.length > 0 && (
              <div className="max-h-[28rem] space-y-3 overflow-y-auto text-xs">
                {chatLog.map((c, i) => (
                  <div key={i} className="space-y-1">
                    <p className="ml-6 rounded-2xl rounded-br-sm bg-primary/15 px-3 py-2 font-medium">{c.q}</p>
                    <div className="mr-6 space-y-2 rounded-2xl rounded-bl-sm border border-border bg-background px-3 py-2">
                      <p className="whitespace-pre-wrap text-foreground/90">{c.a}</p>
                      <div className="rounded-lg border border-primary/30 bg-primary/5 p-2">
                        <p className="mb-1.5 text-[11px] text-muted-foreground">Want Pellux to make these changes in your project?</p>
                        <Button
                          size="sm"
                          className="h-7 w-full rounded-full text-[11px]"
                          aria-label="Switch to Build & apply" title="Switch to Build & apply"
                          disabled={propose.isPending}
                          onClick={() => {
                            enterBuild();
                            propose.mutate(`${c.q}\n\nApply this agreed approach:\n${c.a}`);
                          }}
                        >
                          <Wand2 className="size-4" /> Switch to Build &amp; apply
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {buildError && (
              <ErrorCard
                title="Build failed"
                message={buildError}
                onFix={() => fixWithAi(`The last build failed with: ${buildError}`)}
                onEdit={openEditor}
                onDismiss={() => setBuildError(null)}
                onConnect={() => connectToBuild(`The last build failed with: ${buildError}`)}
                busy={propose.isPending}
              />
            )}
            <BuildDetailsTimeline runs={runs} onPreview={() => { setShowPreview(true); setMobileTab("canvas"); }} />
            {plan && planOptions.length > 1 && (
              <div className="space-y-2 text-xs">
                <p className="font-medium">Choose how to build ({planOptions.length} options)</p>
                {planOptions.map((o, i) => (
                  <div
                    key={i}
                    className={cn(
                      "space-y-2 rounded-lg border p-3",
                      i === 0 ? "border-primary bg-primary/5" : "border-border",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">{o.title}</p>
                      {i === 0 && (
                        <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground">Best</span>
                      )}
                    </div>
                    {o.summary && <p className="text-muted-foreground">{o.summary}</p>}
                    <PlanDetails plan={o.plan} defaultOpen={i === 0} />
                    <Button
                      size="sm"
                      className="w-full"
                      variant={i === 0 ? "default" : "outline"}
                      disabled={propose.isPending}
                      onClick={() => {
                        setPlan(o.plan);
                        setPlanOptions([]);
                        setPendingBuild(true);
                      }}
                    >
                      <Wand2 className="size-4" /> Build this & close plan
                    </Button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" onClick={() => { setPlan(null); setPlanOptions([]); }}>
                  Discard plan
                </Button>
              </div>
            )}
            {plan && planOptions.length <= 1 && (
              <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
                <p className="font-medium">Plan</p>
                <PlanDetails plan={plan} defaultOpen />
                <div className="flex gap-2">
                  <Button size="sm" disabled={propose.isPending} onClick={() => { enterBuild(); propose.mutate(undefined); }}>
                    <Wand2 className="size-4" /> Approve &amp; build
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setPlan(null); setPlanOptions([]); }}>
                    Discard plan
                  </Button>
                </div>
              </div>
            )}
            {proposal && (
              <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
                <p className="text-muted-foreground">{proposal.summary}</p>
                <ul className="space-y-1">
                  {proposal.operations.map((op, i) => (
                    <li key={`${op.path}-${i}`} className="truncate">
                      <span className="font-mono">{op.type}</span> {op.path}
                      {op.newPath ? ` → ${op.newPath}` : ""}
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => apply.mutate()} disabled={apply.isPending}>
                    Apply
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setProposal(null)}>
                    Discard
                  </Button>
                </div>
              </div>
            )}
            <div ref={chatEndRef} aria-hidden className="scroll-mb-96" />
          </div>

        </aside>
      </div>
      <nav aria-label="Project tools" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card">
        <div className="mx-auto flex max-w-[1600px] items-center justify-around gap-2 px-3 py-2">
              <ProjectMenuSheet
                projectId={id}
                onDrafts={() => setHistoryOpen(true)}
                onFiles={() => {
                  setFilesExpanded(true);
                  document.getElementById("project-file-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                onDomains={() => { setSettingsTab("domains"); setSettingsOpen(true); }}
              />
          <ProjectUsersButton projectId={id} />
          <ProjectSecurityButton files={files} busy={propose.isPending} freeLeft={freeLeft} projectId={id} onEscalate={(p, n) => { fixWithLovable(p, n); setMobileTab("chat"); }} onFix={(p) => { fixWithAi(p, "security"); setMobileTab("chat"); }} />
          <Button variant="ghost" size="icon" aria-label="Project settings" title="Project settings" onClick={() => { setSettingsOpen(true); }}><SlidersHorizontal className="size-5" /></Button>
        </div>
      </nav>
    </div>
  );
}
