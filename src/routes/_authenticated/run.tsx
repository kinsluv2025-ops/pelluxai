import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import { Clapperboard, ExternalLink, FilePlus, Loader2, Play, RefreshCw, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app-shell";
import {
  createProject,
  deleteProjectFile,
  getProject,
  listProjects,
  saveProjectFile,
  createVideoJob,
} from "@/lib/app.functions";
import {
  getProjectSandbox,
  getSandboxStatus,
  RUNTIME_PROFILE_OPTIONS,
  startProjectSandbox,
  stopProjectSandbox,
} from "@/lib/sandbox.functions";
import { normalizeProjectPath } from "@/lib/validation";

export const Route = createFileRoute("/_authenticated/run")({
  head: () => ({
    meta: [
      { title: "Run — Pellux AI" },
      {
        name: "description",
        content: "Write code, save it and run it live with output and an isolated sandbox.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RunPage,
});

const SCRATCHPAD = "Run scratchpad";

const STARTER = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>My page</title>
    <style>
      body { font-family: system-ui, sans-serif; padding: 2rem; }
    </style>
  </head>
  <body>
    <h1>Hello from Pellux AI</h1>
    <button onclick="console.log('Button clicked at', new Date().toLocaleTimeString())">
      Click me
    </button>
    <script>
      console.log('Page loaded');
    </script>
  </body>
</html>
`;

/** Injected into the preview so console output and errors show up in the log. */
const CONSOLE_BRIDGE = `<script>
(function () {
  function send(level, args) {
    try {
      parent.postMessage({ __clickAiLog: true, level: level, text: Array.from(args).map(function (a) {
        try { return typeof a === "string" ? a : JSON.stringify(a); } catch (e) { return String(a); }
      }).join(" ") }, "*");
    } catch (e) {}
  }
  ["log", "info", "warn", "error"].forEach(function (level) {
    var original = console[level];
    console[level] = function () { send(level, arguments); original.apply(console, arguments); };
  });
  window.addEventListener("error", function (e) { send("error", [e.message]); });
  window.addEventListener("unhandledrejection", function (e) { send("error", [String(e.reason)]); });
  function frame() {
    var c = document.querySelector("canvas");
    try { return c ? c.toDataURL("image/png") : null; } catch (e) { return null; }
  }
  // Saved code can call clickAI.video("prompt") to render a clip in Video Studio.
  window.clickAI = {
    video: function (prompt, options) {
      options = options || {};
      parent.postMessage({ __clickAiVideo: true, prompt: String(prompt || ""),
        frame: options.frame === false ? null : (options.frameUrl || frame()),
        durationSeconds: options.durationSeconds, aspectRatio: options.aspectRatio }, "*");
    }
  };
  window.addEventListener("message", function (e) {
    if (e.source === parent && e.data && e.data.__clickAiCapture) {
      parent.postMessage({ __clickAiVideo: true, prompt: e.data.prompt, frame: frame() }, "*");
    }
  });
})();
</script>`;

function withBridge(html: string) {
  return html.includes("<head")
    ? html.replace(/<head([^>]*)>/i, `<head$1>${CONSOLE_BRIDGE}`)
    : CONSOLE_BRIDGE + html;
}

type ProjectFile = { path: string; content: string };

/** Inline the project's own CSS and JS files so the preview behaves like a real site. */
function bundlePreview(html: string, files: ProjectFile[]) {
  let out = html;
  for (const file of files) {
    const name = file.path.replace(/^\.?\//, "");
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (name.endsWith(".css")) {
      out = out.replace(
        new RegExp(`<link[^>]+href=["'][^"']*${escaped}["'][^>]*>`, "gi"),
        `<style>\n${file.content}\n</style>`,
      );
    } else if (name.endsWith(".js")) {
      out = out.replace(
        new RegExp(`<script[^>]+src=["'][^"']*${escaped}["'][^>]*>\\s*</script>`, "gi"),
        `<script>\n${file.content}\n</script>`,
      );
    }
  }
  return out;
}

type LogLine = { level: string; text: string; at: string };

function RunPage() {
  const queryClient = useQueryClient();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [path, setPath] = useState("index.html");
  const [code, setCode] = useState(STARTER);
  const [previewHtml, setPreviewHtml] = useState(STARTER);
  const [runCount, setRunCount] = useState(0);
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [profile, setProfile] = useState<"static" | "node" | "vite">("static");
  const logEnd = useRef<HTMLDivElement>(null);

  const projects = useQuery({ queryKey: ["projects"], queryFn: () => listProjects() });
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => getProject({ data: { id: projectId! } }),
    enabled: Boolean(projectId),
  });
  const service = useQuery({ queryKey: ["sandbox-service"], queryFn: () => getSandboxStatus() });
  const sandbox = useQuery({
    queryKey: ["sandbox", projectId],
    queryFn: () => getProjectSandbox({ data: { projectId: projectId! } }),
    enabled: Boolean(projectId),
    refetchInterval: (query) =>
      (query.state.data as { status?: string } | null)?.status === "starting" ? 4000 : false,
  });

  // Pick the scratchpad project (or the newest one) the first time the page opens.
  useEffect(() => {
    if (projectId || !projects.data) return;
    const preferred = projects.data.find((p) => p.name === SCRATCHPAD) ?? projects.data[0];
    if (preferred) setProjectId(preferred.id);
  }, [projects.data, projectId]);

  const files = useMemo(() => project.data?.files ?? [], [project.data]);

  // Load a file into the editor only when the selection actually changes, so a
  // background refresh never wipes what is being typed.
  const loadedKey = useRef<string>("");
  useEffect(() => {
    if (!projectId || project.isLoading) return;
    const key = `${projectId}:${path}`;
    if (loadedKey.current === key) return;
    const file = files.find((f) => f.path === path);
    if (!file && files.length) return;
    loadedKey.current = key;
    const next = file?.content?.trim() ? file.content : STARTER;
    setCode(next);
    setPreviewHtml(next);
  }, [files, path, projectId, project.isLoading]);

  // A brand-new project starts with a real index.html row so sandbox runs work.
  const seeded = useRef<string>("");
  useEffect(() => {
    if (!projectId || project.isLoading || files.length || seeded.current === projectId) return;
    seeded.current = projectId;
    void saveProjectFile({ data: { projectId, path: "index.html", content: STARTER } })
      .then(() => queryClient.invalidateQueries({ queryKey: ["project", projectId] }))
      .catch(() => undefined);
  }, [projectId, project.isLoading, files.length, queryClient]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      // Only accept messages from our own preview frame.
      if (!previewFrame.current || event.source !== previewFrame.current.contentWindow) return;
      const data = event.data as {
        __clickAiLog?: boolean;
        __clickAiVideo?: boolean;
        level?: string;
        text?: string;
        prompt?: string;
        frame?: string | null;
        durationSeconds?: number;
        aspectRatio?: string;
      };
      if (data?.__clickAiVideo) {
        videoRef.current?.(data);
        return;
      }
      if (!data?.__clickAiLog) return;
      setLogs((prev) =>
        [
          ...prev,
          {
            level: data.level ?? "log",
            text: data.text ?? "",
            at: new Date().toLocaleTimeString(),
          },
        ].slice(-200),
      );
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [logs]);

  const ensureProject = useMutation({
    mutationFn: () => createProject({ data: { name: SCRATCHPAD, description: "Code I run live." } }),
    onSuccess: async (row) => {
      setProjectId(row.id);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not create the project."),
  });

  const [videoPrompt, setVideoPrompt] = useState("");
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const makeVideo = useMutation({
    mutationFn: async (input: {
      prompt?: string;
      frame?: string | null;
      durationSeconds?: number;
      aspectRatio?: string;
    }) => {
      const prompt = (input.prompt ?? "").trim();
      if (!prompt) throw new Error("Describe the video you want first.");
      const frame = input.frame && /^data:image\//.test(input.frame) && input.frame.length < 6_000_000 ? input.frame : undefined;
      return createVideoJob({
        data: {
          prompt: prompt.slice(0, 2000),
          durationSeconds: input.durationSeconds ? Math.min(10, Math.max(1, Math.round(input.durationSeconds))) : undefined,
          aspectRatio: input.aspectRatio,
          ...(frame ? { sourceUrl: frame, sourceKind: "image" as const } : {}),
        },
      });
    },
    onSuccess: (result) => {
      if ("ok" in result && result.ok === false) {
        toast.error(result.error);
        setLogs((prev) => [...prev, { level: "error", text: `Video: ${result.error}`, at: new Date().toLocaleTimeString() }]);
        return;
      }
      toast.success("Video started — open Video Studio to watch it render.");
      setLogs((prev) => [...prev, { level: "info", text: "Video job started in Video Studio.", at: new Date().toLocaleTimeString() }]);
      void queryClient.invalidateQueries({ queryKey: ["generations"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not start the video."),
  });
  const videoRef = useRef<(d: { prompt?: string; frame?: string | null; durationSeconds?: number; aspectRatio?: string }) => void>(undefined);
  videoRef.current = (d) => makeVideo.mutate(d);

  const save = useMutation({
    mutationFn: async () => {
      if (!projectId) throw new Error("Choose or create a project first.");
      return saveProjectFile({
        data: { projectId, path: normalizeProjectPath(path) || "index.html", content: code },
      });
    },
    onSuccess: async () => {
      toast.success("Saved");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save."),
  });

  const start = useMutation({
    mutationFn: async () => {
      if (!projectId) throw new Error("Choose or create a project first.");
      await save.mutateAsync();
      return startProjectSandbox({ data: { projectId, profile } });
    },
    onSuccess: async (result) => {
      if ("ok" in result && result.ok === false) {
        toast.error(result.error);
      } else {
        toast.success("Sandbox starting");
      }
      await queryClient.invalidateQueries({ queryKey: ["sandbox", projectId] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not start the sandbox."),
  });

  const addFile = useMutation({
    mutationFn: async (raw: string) => {
      if (!projectId) throw new Error("Choose or create a project first.");
      const clean = normalizeProjectPath(raw);
      if (!clean) throw new Error("Enter a file name like index.html");
      await saveProjectFile({ data: { projectId, path: clean, content: "" } });
      return clean;
    },
    onSuccess: async (clean) => {
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      loadedKey.current = "";
      setPath(clean);
      toast.success(`Created ${clean}`);
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not create the file."),
  });

  const removeFile = useMutation({
    mutationFn: async (target: string) => {
      if (!projectId) throw new Error("Choose a project first.");
      return deleteProjectFile({ data: { projectId, path: target } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      loadedKey.current = "";
      setPath("index.html");
      toast.success("File deleted");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not delete."),
  });

  const stop = useMutation({
    mutationFn: (sandboxId: string) => stopProjectSandbox({ data: { sandboxId } }),
    onSuccess: async () => {
      toast.success("Sandbox stopped");
      await queryClient.invalidateQueries({ queryKey: ["sandbox", projectId] });
    },
  });

  function runLocally() {
    setLogs([]);
    setPreviewHtml(code);
    setRunCount((n) => n + 1);
  }

  function openInTab() {
    const blob = new Blob([code], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const current = sandbox.data as
    | { id: string; status: string; preview_url: string | null; logs: string | null; error: string | null }
    | null
    | undefined;

  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader
        title="Run"
        description="Write code, save it, and see the result live — plus a real container run."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={projectId ?? ""}
          onChange={(e) => setProjectId(e.target.value || null)}
          aria-label="Project"
        >
          <option value="">Choose a project…</option>
          {(projects.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={() => ensureProject.mutate()} disabled={ensureProject.isPending}>
          New scratchpad
        </Button>
        <select
          className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          aria-label="File"
        >
          {(files.length ? files.map((f) => f.path) : ["index.html"]).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
          {!files.some((f) => f.path === "index.html") && <option value="index.html">index.html</option>}
        </select>
        <Button
          size="sm"
          variant="outline"
          disabled={!projectId || addFile.isPending}
          onClick={() => {
            const raw = window.prompt("New file name", "style.css");
            if (raw) addFile.mutate(raw);
          }}
        >
          <FilePlus className="size-3.5" /> New file
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!projectId || removeFile.isPending || !files.some((f) => f.path === path)}
          onClick={() => {
            if (window.confirm(`Delete ${path}?`)) removeFile.mutate(path);
          }}
        >
          <Trash2 className="size-3.5" /> Delete file
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div className="overflow-hidden rounded-xl border border-border">
            <Editor
              height="440px"
              theme="vs-dark"
              language={path.endsWith(".js") ? "javascript" : path.endsWith(".css") ? "css" : "html"}
              value={code}
              onChange={(value) => setCode(value ?? "")}
              options={{ minimap: { enabled: false }, fontSize: 13 }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={runLocally}>
              <Play className="size-3.5" /> Run
            </Button>
            <Button size="sm" variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              Save
            </Button>
            <Button size="sm" variant="outline" onClick={openInTab}>
              <ExternalLink className="size-3.5" /> Open in a tab
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLogs([])}>
              <Trash2 className="size-3.5" /> Clear output
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <iframe
            ref={previewFrame}
            key={`${runCount}-${previewHtml.length}`}
            title="Live preview"
            sandbox="allow-scripts allow-modals"
            srcDoc={withBridge(
              bundlePreview(
                previewHtml,
                files.map((f) => ({
                  path: f.path,
                  content: f.path === path ? code : f.content,
                })),
              ),
            )}
            className="h-[440px] w-full rounded-xl border border-border bg-white"
          />
          <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <p className="text-xs font-medium uppercase text-muted-foreground">Make a video from this code</p>
            <p className="text-xs text-muted-foreground">
              If your page has a canvas, its current picture becomes the first frame. Your code can
              also call <code>clickAI.video("prompt")</code>.
            </p>
            <div className="flex gap-2">
              <input
                className="h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm"
                placeholder="e.g. The shapes slowly spin and glow"
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                aria-label="Video description"
              />
              <Button
                size="sm"
                disabled={makeVideo.isPending || !videoPrompt.trim()}
                onClick={() =>
                  previewFrame.current?.contentWindow?.postMessage(
                    { __clickAiCapture: true, prompt: videoPrompt },
                    "*",
                  )
                }
              >
                {makeVideo.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Clapperboard className="size-3.5" />}
                Generate video
              </Button>
            </div>
            <Link to="/videos" className="text-xs text-primary underline">Open Video Studio</Link>
          </div>
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">Output</p>
            <div className="max-h-40 space-y-1 overflow-auto font-mono text-[11px]">
              {logs.length === 0 ? (
                <p className="text-muted-foreground">Anything your code prints shows up here.</p>
              ) : (
                logs.map((line, i) => (
                  <p
                    key={i}
                    className={line.level === "error" ? "text-destructive" : line.level === "warn" ? "text-amber-500" : ""}
                  >
                    <span className="text-muted-foreground">{line.at} </span>
                    {line.text}
                  </p>
                ))
              )}
              <div ref={logEnd} />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">Run in a real container</h2>
            <p className="text-xs text-muted-foreground">
              Saves the file first, then starts an isolated sandbox
              {service.data ? ` via ${service.data.provider}` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={profile}
              onChange={(e) => setProfile(e.target.value as typeof profile)}
              aria-label="Runtime"
            >
              {RUNTIME_PROFILE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              disabled={!projectId || !service.data?.configured || start.isPending}
              onClick={() => start.mutate()}
            >
              {start.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              Run sandbox
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void sandbox.refetch()}>
              <RefreshCw className="size-3.5" />
            </Button>
            {current?.status === "running" && (
              <Button size="sm" variant="outline" onClick={() => stop.mutate(current.id)}>
                Stop
              </Button>
            )}
          </div>
        </div>

        {!service.data?.configured && (
          <p className="text-xs text-amber-500">
            Container runs need an E2B key. An administrator can add it in Admin → Providers.
          </p>
        )}

        {current && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Status: <span className="font-medium text-foreground">{current.status}</span>
              {current.error ? ` — ${current.error}` : ""}
            </p>
            {current.preview_url && current.status === "running" && (
              <a className="text-xs underline" href={current.preview_url} target="_blank" rel="noreferrer noopener">
                Open the sandbox preview in a new tab
              </a>
            )}
            {current.logs && (
              <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-3 text-[11px] leading-relaxed">
                {current.logs}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
