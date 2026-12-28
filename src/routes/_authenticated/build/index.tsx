import { ProjectIcon } from "@/components/project-icon";
import { useDraft } from "@/hooks/use-draft";
import { ImportGuideDialog } from "@/components/import-guide-dialog";
import { ProjectBannerDialog } from "@/components/project-banner-dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  FileArchive,
  FolderOpen,
  Github,
  Loader2,
  Plug,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { NewProjectBuilder } from "@/components/new-project-builder";
import { DeleteProjectDialog } from "@/components/delete-project-dialog";
import { DuplicateProjectDialog } from "@/components/duplicate-project-dialog";
import { createProject, generateProject, listProjects } from "@/lib/app.functions";
import { ConnectorsDirectory } from "@/components/connectors-directory";
import { ConnectSupabaseMenu, useConnectSupabase } from "@/components/connect-supabase-link";
import { importGithubRepo, importProjectFiles } from "@/lib/project-import.functions";

const SUPABASE_NOTICES: Record<string, string> = {
  failed: "Supabase could not be connected. Please try again.",
  signin: "Your sign-in could not be confirmed. Open Pellux AI in its own tab, sign in and try again.",
  setup: "Supabase connect is not set up yet. The Supabase keys need to be added first.",
  project: "Choose which project to connect Supabase to.",
};

export const Route = createFileRoute("/_authenticated/build/")({
  validateSearch: (search: Record<string, unknown>): { supabase?: string; project?: string; hop?: string } => ({
    ...(search["hop"] != null ? { hop: "1" } : {}),
    ...(typeof search["supabase"] === "string" ? { supabase: search["supabase"] } : {}),
    ...(typeof search["project"] === "string" ? { project: search["project"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Projects — Pellux AI" },
      { name: "description", content: "Create, import and manage AI-generated software projects." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Projects — Pellux AI" },
      { property: "og:description", content: "Create, import and manage AI-generated software projects." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProjectsPage,
});

type Tab = "generate" | "import" | "connectors";

const TEMPLATES = [
  "A SaaS starter with landing page, pricing, sign up and sign in, a user dashboard, account settings and saved user data — ready to use with no setup or API keys",
  "A crypto wallet dashboard with balances, send, receive and swap",
  "A modern SaaS landing page with pricing and FAQ",
  "A personal portfolio with projects grid and contact form",
  "A small online shop with product cards and a cart",
];

const TEXT_EXT = /\.(html?|css|js|jsx|ts|tsx|json|md|txt|svg|xml|ya?ml|mjs|cjs)$/i;

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const AUTH_PROMPT = `Also include REAL user accounts using the Pellux Auth SDK. Add this exact tag in <head>: <script src="https://pelluxai.app/pellux-auth.js" data-project="__PELLUX_PROJECT_ID__"></script>
It exposes window.PelluxAuth with promise methods: signUp(email, password, name?), signIn(email, password), signInWithGoogle(), signOut(), getUser() (returns {id,email,provider,displayName} or null), onChange(cb), and PelluxAuth.ready (promise resolving to the current user). Build a polished Sign in / Sign up screen with ONLY email & password and a 'Continue with Google' button (no phone and no Apple sign-in), an 'or' divider, email and password fields, a Sign in/Sign up toggle, a Terms/Privacy checkbox on sign up, and visible error messages (catch errors and show err.message). On load await PelluxAuth.ready to restore the session; show the user's email with a Sign out button in the header. Do NOT use localStorage for accounts or fake auth.`;

function ProjectsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("generate");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useDraft("new-project");
  const [withAuth, setWithAuth] = useState(true);
  const [creating, setCreating] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const PREVIEW_COUNT = 6;

  // The connect address sends people back here when it needs the sign-in confirmed or has something to report.
  const { supabase: supabaseNotice, project: supabaseProject, hop: supabaseHop } = Route.useSearch();
  const connectSupabase = useConnectSupabase();
  const handledNotice = useRef<string | null>(null);
  useEffect(() => {
    if (!supabaseNotice || handledNotice.current === supabaseNotice) return;
    handledNotice.current = supabaseNotice;
    if (supabaseNotice === "connect" && supabaseProject) {
      // Arriving by a link never starts a connection on its own: the person confirms with their own click.
      const project = supabaseProject;
      const hop = Boolean(supabaseHop);
      toast("Connect Supabase to your project?", {
        description: "Only continue if you asked for this.",
        duration: 60000,
        action: { label: "Connect", onClick: () => void connectSupabase.start(project, hop) },
      });
    } else if (supabaseNotice === "connect") {
      toast.error(SUPABASE_NOTICES["project"]);
    } else {
      toast.error(SUPABASE_NOTICES[supabaseNotice] ?? SUPABASE_NOTICES["failed"]);
    }
    void navigate({ to: "/build", search: {}, replace: true });
  }, [supabaseNotice, supabaseProject, supabaseHop, connectSupabase, navigate]);

  const projects = useQuery({ queryKey: ["projects"], queryFn: () => listProjects() });
  const open = async (id: string) => {
    await queryClient.invalidateQueries({ queryKey: ["projects"] });
    void navigate({ to: "/build/$id", params: { id } });
  };
  const onErr = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");

  const blank = useMutation({
    mutationFn: () => createProject({ data: { name: name || "Untitled project", starter: true } }),
    onSuccess: (p) => open(p.id),
    onError: onErr,
  });
  const generate = useMutation({
    mutationFn: (p: string) => generateProject({ data: { prompt: p } }),
    onSuccess: (res) => {
      toast.success(`Created ${res.name} with ${res.fileCount} files`);
      return open(res.projectId);
    },
    onError: onErr,
  });
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const out: { path: string; content: string }[] = [];
      let projectName = "Imported project";
      for (const file of files) {
        if (file.name.toLowerCase().endsWith(".zip")) {
          projectName = file.name.replace(/\.zip$/i, "");
          const JSZip = (await import("jszip")).default;
          const zip = await JSZip.loadAsync(file);
          const entries = Object.values(zip.files).filter(
            (f) => !f.dir && TEXT_EXT.test(f.name) && !/node_modules\/|\.git\//.test(f.name),
          );
          // Strip a single shared top folder (GitHub "Download ZIP" style).
          const tops = new Set(entries.map((e) => e.name.split("/")[0]));
          const strip = tops.size === 1 && entries.every((e) => e.name.includes("/"));
          for (const e of entries) {
            const path = strip ? e.name.split("/").slice(1).join("/") : e.name;
            out.push({ path, content: await e.async("string") });
          }
        } else if (TEXT_EXT.test(file.name)) {
          const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
          const path = rel ? rel.split("/").slice(1).join("/") || file.name : file.name;
          if (rel) projectName = rel.split("/")[0] ?? projectName;
          if (/node_modules\/|\.git\//.test(path)) continue;
          out.push({ path, content: await file.text() });
        }
      }
      const files2 = out.filter((f) => f.content.length <= 500_000).slice(0, 200);
      if (!files2.length) throw new Error("No code files found. Upload HTML, CSS, JS or a ZIP.");
      return importProjectFiles({ data: { name: projectName.slice(0, 80), files: files2 } });
    },
    onSuccess: (res) => {
      toast.success(`Imported ${res.fileCount} files`);
      return open(res.projectId);
    },
    onError: onErr,
  });
  const [ghUrl, setGhUrl] = useState("");
  const ghImport = useMutation({
    mutationFn: (url: string) => importGithubRepo({ data: { url } }),
    onSuccess: (res) => {
      toast.success(`Imported ${res.fileCount} files from GitHub`);
      return open(res.projectId);
    },
    onError: onErr,
  });

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return (projects.data ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q),
    );
  }, [projects.data, search]);

  const tabs: { id: Tab; label: string; icon: typeof Sparkles }[] = [
    { id: "generate", label: "Create", icon: Sparkles },
    { id: "import", label: "Import", icon: Upload },
    { id: "connectors", label: "Connectors", icon: Plug },
  ];

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-4 grid min-w-0 gap-3 lg:flex lg:items-start lg:justify-between">
        <PageHeader
          title="Projects"
          description="Create with AI, import your code, and connect your tools."
        />
        <div className="flex min-w-0 flex-col items-start gap-2 lg:flex-row lg:items-start">
          <ConnectSupabaseMenu projects={projects.data ?? []} loading={projects.isLoading} />
          <ImportGuideDialog />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card">
        <div className="flex gap-1 border-b border-border p-2">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition sm:flex-none ${
                tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <t.icon className="size-4" />
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4">
          {tab === "generate" && creating && (
            <NewProjectBuilder
              prompt={creating}
              onDone={(id, n, count) => { toast.success(`Created ${n} with ${count} files`); setPrompt(""); void open(id); }}
              onCancel={() => { setCreating(null); void queryClient.invalidateQueries({ queryKey: ["projects"] }); }}
              onError={(e) => { onErr(e); setCreating(null); void queryClient.invalidateQueries({ queryKey: ["projects"] }); }}
            />
          )}
          {tab === "generate" && !creating && (
            <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  setCreating(withAuth ? `${prompt}\n\n${AUTH_PROMPT}` : prompt);
                }}
              >
                <Label htmlFor="prompt">Describe your app</Label>
                <Textarea
                  id="prompt"
                  rows={4}
                  required
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="A single-page pomodoro timer with dark mode and keyboard shortcuts"
                />
                <div className="flex flex-wrap gap-2">
                  {TEMPLATES.map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => setPrompt(t)}
                      className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      {t.split(" with")[0]}
                    </button>
                  ))}
                </div>
                <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-primary"
                    checked={withAuth}
                    onChange={(e) => setWithAuth(e.target.checked)}
                  />
                  <span>
                    <span className="font-medium">Add sign-up & login</span>
                    <span className="block text-xs text-muted-foreground">
                      Email & password and Google sign-up with real saved accounts.
                    </span>
                  </span>
                </label>
                <Button type="submit" disabled={generate.isPending}>
                  {generate.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                  {generate.isPending ? "Building your app…" : "Generate project"}
                </Button>
                {generate.isPending && (
                  <p className="text-xs text-muted-foreground" role="status">
                    Pellux AI is writing and checking your files. This usually takes 1–3 minutes — keep this page open.
                  </p>
                )}
              </form>
              <form
                className="space-y-3 rounded-xl border border-border bg-background/40 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  blank.mutate();
                }}
              >
                <Label htmlFor="name">Or start empty</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="My project" />
                <Button type="submit" variant="outline" className="w-full" disabled={blank.isPending}>
                  <Plus className="size-4" /> Create empty project
                </Button>
              </form>
            </div>
          )}

          {tab === "import" && (
            <div className="grid gap-4">
              <form
                className="space-y-3 rounded-xl border border-border p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (ghUrl.trim()) ghImport.mutate(ghUrl.trim());
                }}
              >
                <div className="flex items-center gap-2 font-medium">
                  <Github className="size-4 text-primary" /> Import from GitHub
                </div>
                <p className="text-sm text-muted-foreground">
                  Paste a repository link. All files and folders come in automatically. Private repos use your connected GitHub account.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={ghUrl}
                    onChange={(e) => setGhUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo"
                    aria-label="GitHub repository link"
                  />
                  <Button type="submit" disabled={ghImport.isPending || !ghUrl.trim()}>
                    {ghImport.isPending ? <Loader2 className="size-4 animate-spin" /> : <Github className="size-4" />}
                    Import
                  </Button>
                </div>
              </form>



              <div className="space-y-3 rounded-xl border border-border p-4">
                <div className="flex items-center gap-2 font-medium">
                  <FileArchive className="size-4 text-primary" /> Import project files
                </div>
                <p className="text-sm text-muted-foreground">
                  Upload a ZIP (like GitHub's "Download ZIP"), a folder, or single code files.
                </p>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
                    <FileArchive className="size-4" /> ZIP or files
                    <input
                      type="file"
                      multiple
                      accept=".zip,.html,.htm,.css,.js,.jsx,.ts,.tsx,.json,.md,.svg"
                      className="hidden"
                      onChange={(e) => {
                        const f = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        if (f.length) upload.mutate(f);
                      }}
                    />
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
                    <FolderOpen className="size-4" /> Folder
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      {...({ webkitdirectory: "" } as Record<string, string>)}
                      onChange={(e) => {
                        const f = Array.from(e.target.files ?? []);
                        e.target.value = "";
                        if (f.length) upload.mutate(f);
                      }}
                    />
                  </label>
                </div>
                {upload.isPending && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Importing…
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === "connectors" && (
            <div className="space-y-3">
            <div className="rounded-xl border border-border p-4 text-sm">
              <p className="font-medium">One place for project integrations</p>
              <p className="mt-1 text-muted-foreground">Open a project and choose Integrations for OAuth & sign-in, Cloud & data, secrets, GitHub, payments, email and APIs. Platform-wide credentials stay in the private Admin panel.</p>
            </div>
            <ConnectorsDirectory hint="Open a project and choose Integrations to set a connector up." />
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Your projects</h2>
          <Button size="sm" variant={showAll ? "secondary" : "default"} onClick={() => setShowAll((v) => !v)}>
            <FolderOpen className="size-4" />
            {showAll ? "Show less" : `View all ${projects.data?.length ?? 0}`}
          </Button>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search projects" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {projects.isLoading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : filtered.length ? (
          (showAll || search ? filtered : filtered.slice(0, PREVIEW_COUNT)).map((project) => (
            <div
              key={project.id}
              className="group flex flex-col overflow-hidden rounded-xl border border-border bg-card transition hover:border-primary/50"
            >
              {project.banner_url ? (
                <img src={project.banner_url} alt="" loading="lazy" className="aspect-[3/1] w-full object-cover" />
              ) : (
                <div className="aspect-[3/1] w-full bg-gradient-to-br from-primary/25 via-muted to-background" />
              )}
              <div className="flex flex-1 flex-col p-4">
              <ProjectIcon name={project.name} iconUrl={project.icon_url} className="-mt-10 mb-3 ring-4 ring-card" />
              <Link
                to="/build/$id"
                params={{ id: project.id }}
                className="truncate font-medium hover:underline"
              >
                {project.name}
              </Link>
              <p className="mt-1 line-clamp-2 flex-1 text-sm text-muted-foreground">
                {project.description ?? "No description"}
              </p>
              <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                <span>Updated {timeAgo(project.updated_at)}</span>
                <div className="flex gap-1">
                  <ProjectBannerDialog project={project} />
                  <Button asChild size="sm" variant="secondary">
                    <Link to="/build/$id" params={{ id: project.id }}>Open</Link>
                  </Button>
                  <DuplicateProjectDialog
                    projectId={project.id}
                    projectName={project.name}
                    trigger={<Button size="sm" variant="ghost" aria-label="Duplicate project" title="Duplicate"><Copy className="size-4" /></Button>}
                  />
                  <DeleteProjectDialog
                    projectId={project.id}
                    projectName={project.name}
                    trigger={<Button size="sm" variant="ghost" aria-label="Delete project"><Trash2 className="size-4" /></Button>}
                  />
                </div>
              </div>
              </div>
            </div>
          ))
        ) : (
          <div className="sm:col-span-2 lg:col-span-3">
            <EmptyState
              title={search ? "No matching projects" : "No projects yet"}
              description={search ? "Try another search." : "Create or import one above to get started."}
            />
          </div>
        )}
      </div>
    </div>
  );
}
