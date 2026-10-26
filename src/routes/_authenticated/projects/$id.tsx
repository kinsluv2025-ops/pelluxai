import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import {
  Brain,
  ExternalLink,
  FilePlus,
  History,
  Loader2,
  Monitor,
  Play,
  RotateCw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Wand2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, PageHeader } from "@/components/app-shell";
import { GithubExportDialog } from "@/components/github-export-dialog";
import { PublishProjectDialog } from "@/components/publish-project-dialog";
import { ProjectSettingsDialog } from "@/components/project-settings-dialog";
import { ProjectZipButton } from "@/components/project-zip-button";
import {
  applyProjectChanges,
  deleteProjectFile,
  getProject,
  listProjectVersions,
  proposeProjectChanges,
  restoreProjectVersion,
  saveProjectFile,
} from "@/lib/app.functions";
import { planProjectChanges } from "@/lib/project-build.functions";
import { cn } from "@/lib/utils";
import { isSafePath, normalizeProjectPath } from "@/lib/validation";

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

export const Route = createFileRoute("/_authenticated/projects/$id")({
  head: () => ({
    meta: [
      { title: "Project workspace — Pellux AI" },
      { name: "description", content: "Edit generated project files and apply reviewed AI changes." },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => <ErrorState message="This project could not be loaded." />,
  notFoundComponent: () => <ErrorState message="Project not found." />,
  component: ProjectWorkspace,
});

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
  const versions = useQuery({
    queryKey: ["project-versions", id],
    queryFn: () => listProjectVersions({ data: { projectId: id } }),
  });

  const files = useMemo(() => project.data?.files ?? [], [project.data]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [instruction, setInstruction] = useState("");
  const [proposal, setProposal] = useState<{ summary: string; operations: Operation[] } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [device, setDevice] = useState<(typeof DEVICES)[number]["id"] | "phone">("desktop");
  const [phoneId, setPhoneId] = useState<(typeof PHONES)[number]["id"]>("iphone-15");
  const phone = PHONES.find((p) => p.id === phoneId)!;
  const frameWidth = device === "phone" ? `${phone.width}px` : DEVICES.find((d) => d.id === device)!.width;
  const frameHeight = device === "phone" ? `${phone.height}px` : "520px";
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!activePath && files.length) setActivePath(files[0]!.path);
  }, [files, activePath]);

  useEffect(() => {
    const file = files.find((f) => f.path === activePath);
    setDraft(file?.content ?? "");
  }, [activePath, files]);

  const save = useMutation({
    mutationFn: async () => {
      if (!activePath) throw new Error("Select or create a file first.");
      return saveProjectFile({ data: { projectId: id, path: activePath, content: draft } });
    },
    onSuccess: async () => {
      toast.success("Saved");
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save."),
  });

  const removeFile = useMutation({
    mutationFn: (path: string) => deleteProjectFile({ data: { projectId: id, path } }),
    onSuccess: async () => {
      setActivePath(null);
      await queryClient.invalidateQueries({ queryKey: ["project", id] });
    },
  });

  const [mode, setMode] = useState<"instant" | "review" | "plan">("instant");
  const [tier, setTier] = useState<"fast" | "deep">("fast");
  const [plan, setPlan] = useState<string | null>(null);
  const autoRoll = mode !== "review";
  const [lastBuild, setLastBuild] = useState<{ summary: string; operations: Operation[] } | null>(null);

  const draftPlan = useMutation({
    mutationFn: () => planProjectChanges({ data: { projectId: id, instruction, tier } }),
    onSuccess: (res) => (res.ok ? setPlan(res.plan) : toast.error(res.error)),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not draft a plan."),
  });

  const propose = useMutation({
    mutationFn: async () => {
      const data = await proposeProjectChanges({
        data: plan ? { projectId: id, instruction, tier, plan } : { projectId: id, instruction, tier },
      });
      setPlan(null);
      if (!data.ok || !autoRoll || !data.operations.length) return { data, applied: false };
      await applyProjectChanges({
        data: {
          projectId: id,
          operations: data.operations,
          description: `AI build: ${instruction}`.slice(0, 200),
        },
      });
      return { data, applied: true };
    },
    onSuccess: async ({ data, applied }) => {
      if (!data.ok) {
        toast.error(data.error);
        return;
      }
      if (!data.operations.length) {
        toast.info("No file changes were needed.");
        return;
      }
      const result = data as { summary: string; operations: Operation[] };
      if (applied) {
        setLastBuild(result);
        setInstruction("");
        toast.success(`Built — ${result.operations.length} file(s) changed`);
        await queryClient.invalidateQueries({ queryKey: ["project", id] });
        await queryClient.invalidateQueries({ queryKey: ["project-versions", id] });
      } else {
        setProposal(result);
      }
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not build changes."),
  });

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
    },
  });

  const indexHtml = files.find((f) => f.path === "index.html");

  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader
        title={project.data?.project.name ?? "Project"}
        description={project.data?.project.description ?? "Edit files and apply reviewed AI changes."}
      />

      <div className="grid gap-4 lg:grid-cols-[220px_1fr_320px]">
        <aside className="rounded-xl border border-border bg-card p-2">
          <div className="flex items-center justify-between px-2 py-1">
            <span className="text-xs font-medium uppercase text-muted-foreground">Files</span>
            <button
              aria-label="New file"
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
            </button>
          </div>
          <ul className="space-y-0.5">
            {files.map((file) => (
              <li key={file.id} className="group flex items-center gap-1">
                <button
                  className={cn(
                    "min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs hover:bg-accent",
                    file.path === activePath && "bg-accent",
                  )}
                  onClick={() => setActivePath(file.path)}
                >
                  {file.path}
                </button>
                <button
                  aria-label={`Delete ${file.path}`}
                  className="opacity-0 group-hover:opacity-100"
                  onClick={() => {
                    if (window.confirm(`Delete ${file.path}?`)) removeFile.mutate(file.path);
                  }}
                >
                  <Trash2 className="size-3.5 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm text-muted-foreground">{activePath ?? "No file selected"}</p>
            <div className="flex gap-2">
              <ProjectZipButton name={project.data?.project.name ?? "project"} files={files} />
              <GithubExportDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
              <PublishProjectDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
              <ProjectSettingsDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
              {indexHtml && (
                <Button size="sm" variant="outline" onClick={() => setShowPreview((v) => !v)}>
                  <Play className="size-3.5" /> {showPreview ? "Hide preview" : "Preview"}
                </Button>
              )}
              <Button size="sm" onClick={() => save.mutate()} disabled={!activePath || save.isPending}>
                <Save className="size-3.5" /> Save
              </Button>
            </div>
          </div>

          {showPreview && indexHtml ? (
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-1 rounded-lg border border-border bg-card p-1">
                {DEVICES.map((d) => (
                  <button
                    key={d.id}
                    aria-label={d.label}
                    title={d.label}
                    className={cn("rounded p-1.5", device === d.id && "bg-accent")}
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
                  className={cn("rounded border border-border bg-background px-1.5 py-1 text-xs", device === "phone" && "bg-accent")}
                >
                  <option value="" disabled>iPhone / Android…</option>
                  {PHONES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.width}×{p.height})
                    </option>
                  ))}
                </select>
                <span className="mx-1 h-4 w-px bg-border" />
                <button aria-label="Reload preview" title="Reload" className="rounded p-1.5 hover:bg-accent" onClick={() => setReloadKey((k) => k + 1)}>
                  <RotateCw className="size-4" />
                </button>
                <button
                  aria-label="Open in new tab"
                  title="Open in new tab"
                  className="rounded p-1.5 hover:bg-accent"
                  onClick={() => {
                    const url = URL.createObjectURL(new Blob([indexHtml.content], { type: "text/html" }));
                    window.open(url, "_blank", "noopener");
                  }}
                >
                  <ExternalLink className="size-4" />
                </button>
              </div>
              <div className="flex justify-center overflow-auto rounded-xl border border-border bg-muted/30 p-2">
                <iframe
                  key={reloadKey}
                  title="Project preview"
                  sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"
                  srcDoc={indexHtml.content}
                  style={{ width: frameWidth, height: frameHeight, maxWidth: "100%" }}
                  className={cn(
                    "shrink-0 bg-background",
                    device === "phone" ? "rounded-[2rem] border-[10px] border-foreground/80 shadow-xl" : "rounded-lg",
                    device === "tablet" || device === "mobile" ? "border border-border shadow-lg" : "",
                  )}
                />
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border">
              <Editor
                height="520px"
                theme="vs-dark"
                language={languageFor(activePath ?? "")}
                value={draft}
                onChange={(value) => setDraft(value ?? "")}
                options={{ minimap: { enabled: false }, fontSize: 13 }}
              />
            </div>
          )}
        </section>


        <aside className="space-y-4">
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Ask for changes</h2>
            <div className="grid grid-cols-3 rounded-md border border-border p-0.5 text-[11px]" role="group" aria-label="Build mode">
              {(["instant", "review", "plan"] as const).map((m) => (
                <button
                  key={m}
                  className={cn("rounded px-2 py-1 capitalize", mode === m && "bg-primary text-primary-foreground")}
                  onClick={() => {
                    setMode(m);
                    setPlan(null);
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {mode === "instant"
                ? "Changes are written straight into your files."
                : mode === "review"
                  ? "See the list of changes first, then Apply or Discard."
                  : "Get a step-by-step plan first, then build it."}
            </p>
            <div className="grid grid-cols-2 gap-1 text-[11px]" role="group" aria-label="AI speed">
              <button
                className={cn("flex items-center justify-center gap-1 rounded-md border border-border py-1", tier === "fast" && "border-primary bg-primary/10")}
                onClick={() => setTier("fast")}
              >
                <Zap className="size-3" /> Fast
              </button>
              <button
                className={cn("flex items-center justify-center gap-1 rounded-md border border-border py-1", tier === "deep" && "border-primary bg-primary/10")}
                onClick={() => setTier("deep")}
              >
                <Brain className="size-3" /> Deep thinking
              </button>
            </div>
            <Textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && instruction.trim())
                  mode === "plan" && !plan ? draftPlan.mutate() : propose.mutate();
              }}
              placeholder="Add a dark mode toggle to the header"
              aria-label="Change instruction"
            />
            {mode === "plan" && !plan ? (
              <Button
                size="sm"
                className="w-full"
                onClick={() => draftPlan.mutate()}
                disabled={draftPlan.isPending || !instruction.trim()}
              >
                {draftPlan.isPending ? <Loader2 className="size-4 animate-spin" /> : <Brain className="size-4" />}
                {draftPlan.isPending ? "Planning…" : "Make a plan"}
              </Button>
            ) : (
              <Button
                size="sm"
                className="w-full"
                onClick={() => propose.mutate()}
                disabled={propose.isPending || !instruction.trim()}
              >
                {propose.isPending ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                {propose.isPending ? "Building…" : plan ? "Approve & build" : autoRoll ? "Build changes" : "Propose changes"}
              </Button>
            )}
            {plan && (
              <div className="space-y-2 rounded-lg border border-border p-3 text-xs">
                <p className="font-medium">Plan</p>
                <p className="whitespace-pre-wrap text-muted-foreground">{plan}</p>
                <Button size="sm" variant="outline" onClick={() => setPlan(null)}>
                  Discard plan
                </Button>
              </div>
            )}
            {lastBuild && !proposal && (
              <div className="space-y-1 rounded-lg border border-border p-3 text-xs">
                <p className="font-medium">Built ✓</p>
                {lastBuild.summary && <p className="text-muted-foreground">{lastBuild.summary}</p>}
                <ul className="space-y-0.5">
                  {lastBuild.operations.map((op, i) => (
                    <li key={`${op.path}-${i}`} className="truncate font-mono">
                      {op.type.replace("_FILE", "").toLowerCase()} {op.path}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground">Undo anytime from Versions below.</p>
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
          </div>

          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <History className="size-4" /> Versions
            </h2>
            {versions.data?.length ? (
              <ul className="space-y-1 text-xs">
                {versions.data.map((version) => (
                  <li key={version.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      v{version.version_number} · {version.description ?? "snapshot"}
                    </span>
                    <button
                      className="text-primary hover:underline"
                      onClick={() => {
                        if (window.confirm("Restore this version? Current files will be replaced."))
                          restore.mutate(version.id);
                      }}
                    >
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No versions yet.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
