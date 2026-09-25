import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { createProject, deleteProject, generateProject, listProjects } from "@/lib/app.functions";

export const Route = createFileRoute("/_authenticated/projects/")({
  head: () => ({
    meta: [
      { title: "Projects — One Click AI" },
      { name: "description", content: "Create and manage AI-generated software projects." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");

  const projects = useQuery({ queryKey: ["projects"], queryFn: () => listProjects() });

  const blank = useMutation({
    mutationFn: () => createProject({ data: { name: name || "Untitled project" } }),
    onSuccess: async (project) => {
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      void navigate({ to: "/projects/$id", params: { id: project.id } });
    },
  });

  const generate = useMutation({
    mutationFn: () => generateProject({ data: { prompt } }),
    onSuccess: async (res) => {
      toast.success(`Created ${res.name} with ${res.fileCount} files`);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      void navigate({ to: "/projects/$id", params: { id: res.projectId } });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Project generation failed."),
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteProject({ data: { id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
  });

  return (
    <div className="mx-auto max-w-6xl p-6">
      <PageHeader
        title="Projects"
        description="Describe an app and One Click AI generates structured files you can review and edit."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <form
          className="space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            generate.mutate();
          }}
        >
          <Label htmlFor="prompt">Generate from a description</Label>
          <Textarea
            id="prompt"
            rows={4}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="A single-page pomodoro timer with dark mode and keyboard shortcuts"
          />
          <Button type="submit" disabled={generate.isPending}>
            {generate.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            Generate project
          </Button>
        </form>

        <form
          className="space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            blank.mutate();
          }}
        >
          <Label htmlFor="name">Start an empty project</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My project"
          />
          <Button type="submit" variant="outline" disabled={blank.isPending}>
            Create empty project
          </Button>
        </form>
      </div>

      <div className="mt-8 space-y-3">
        {projects.data?.length ? (
          projects.data.map((project) => (
            <div
              key={project.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
            >
              <div className="min-w-0">
                <Link
                  to="/projects/$id"
                  params={{ id: project.id }}
                  className="font-medium hover:underline"
                >
                  {project.name}
                </Link>
                <p className="truncate text-sm text-muted-foreground">
                  {project.description ?? "No description"}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (window.confirm(`Delete "${project.name}" and all its files?`)) {
                    remove.mutate(project.id);
                  }
                }}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))
        ) : (
          <EmptyState title="No projects yet" description="Generate one above to get started." />
        )}
      </div>
    </div>
  );
}
