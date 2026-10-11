import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import { FilePlus, History, Loader2, Play, Save, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, PageHeader } from "@/components/app-shell";
import { GithubExportDialog } from "@/components/github-export-dialog";
import {
  applyProjectChanges,
  deleteProjectFile,
  getProject,
  listProjectVersions,
  proposeProjectChanges,
  restoreProjectVersion,
  saveProjectFile,
} from "@/lib/app.functions";
import {
  getProjectSandbox,
  getSandboxStatus,
  RUNTIME_PROFILE_OPTIONS,
  startProjectSandbox,
  stopProjectSandbox,
} from "@/lib/sandbox.functions";
import { cn } from "@/lib/utils";
import { isSafePath, normalizeProjectPath } from "@/lib/validation";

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

  const propose = useMutation({
    mutationFn: () => proposeProjectChanges({ data: { projectId: id, instruction } }),
    onSuccess: (data) => {
      if (!data.ok) {
        toast.error(data.error);
        return;
      }
      if (!data.operations.length) toast.info("No file changes were proposed.");
      setProposal(data as { summary: string; operations: Operation[] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not propose changes."),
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
              <GithubExportDialog projectId={id} projectName={project.data?.project.name ?? "project"} />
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
            <iframe
              title="Project preview"
              sandbox=""
              srcDoc={indexHtml.content}
              className="h-[520px] w-full rounded-xl border border-border bg-white"
            />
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

          <SandboxPanel projectId={id} fileCount={files.length} />
        </section>


        <aside className="space-y-4">
          <div className="space-y-2 rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-medium">Ask for changes</h2>
            <Textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Add a dark mode toggle to the header"
              aria-label="Change instruction"
            />
            <Button
              size="sm"
              className="w-full"
              onClick={() => propose.mutate()}
              disabled={propose.isPending || !instruction.trim()}
            >
              {propose.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Wand2 className="size-4" />
              )}
              Propose changes
            </Button>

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

/**
 * Runs the generated project in an isolated container provided by an external
 * sandbox service. Nothing is executed on Pellux AI's own servers.
 */
function SandboxPanel({ projectId, fileCount }: { projectId: string; fileCount: number }) {
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState<"static" | "node" | "vite">("static");

  const service = useQuery({ queryKey: ["sandbox-service"], queryFn: () => getSandboxStatus() });
  const sandbox = useQuery({
    queryKey: ["sandbox", projectId],
    queryFn: () => getProjectSandbox({ data: { projectId } }),
    refetchInterval: (query) => (query.state.data?.status === "starting" ? 4000 : false),
  });

  const start = useMutation({
    mutationFn: () => startProjectSandbox({ data: { projectId, profile } }),
    onSuccess: async (result) => {
      if (result && typeof result === "object" && "ok" in result && result.ok === false) {
        toast.error(result.error);
        await queryClient.invalidateQueries({ queryKey: ["sandbox", projectId] });
        return;
      }
      toast.success("Sandbox started");
      await queryClient.invalidateQueries({ queryKey: ["sandbox", projectId] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not start sandbox."),
  });

  const stop = useMutation({
    mutationFn: (sandboxId: string) => stopProjectSandbox({ data: { sandboxId } }),
    onSuccess: async () => {
      toast.success("Sandbox stopped");
      await queryClient.invalidateQueries({ queryKey: ["sandbox", projectId] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not stop sandbox."),
  });

  const current = sandbox.data;
  const configured = service.data?.configured ?? false;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium">Run in sandbox</h2>
          <p className="text-xs text-muted-foreground">
            Isolated container preview{service.data ? ` via ${service.data.provider}` : ""}. No code runs
            on Pellux AI servers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={profile}
            onChange={(e) => setProfile(e.target.value as typeof profile)}
          >
            {RUNTIME_PROFILE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={!configured || fileCount === 0 || start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
            Run sandbox
          </Button>
          {current?.status === "running" && (
            <Button size="sm" variant="outline" onClick={() => stop.mutate(current.id)} disabled={stop.isPending}>
              Stop
            </Button>
          )}
        </div>
      </div>

      {configured && fileCount === 0 && (
        <p className="text-xs text-muted-foreground">
          Add at least one file (for example index.html) before running the sandbox.
        </p>
      )}

      {!configured && (
        <p className="text-xs text-amber-500">
          Sandbox execution is not configured yet. An administrator must add the sandbox service
          credentials (E2B or Daytona) before generated projects can run.
        </p>
      )}

      {current && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Status: <span className="font-medium text-foreground">{current.status}</span>
            {current.error ? ` — ${current.error}` : ""}
          </p>
          {current.preview_url && current.status === "running" && (
            <>
              <a
                className="text-xs underline"
                href={current.preview_url}
                target="_blank"
                rel="noreferrer noopener"
              >
                Open preview in a new tab
              </a>
              <iframe
                title="Sandbox preview"
                src={current.preview_url}
                sandbox="allow-scripts allow-forms allow-same-origin"
                className="h-[420px] w-full rounded-lg border border-border bg-white"
              />
            </>
          )}
          {current.logs && (
            <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-3 text-[11px] leading-relaxed">
              {current.logs}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
