import { useState } from "react";
import { useDraft } from "@/hooks/use-draft";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import Editor from "@monaco-editor/react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/app-shell";
import { codeAssist } from "@/lib/app.functions";

export const Route = createFileRoute("/_authenticated/code")({
  head: () => ({
    meta: [
      { title: "Code Studio — Pellux AI" },
      { name: "description", content: "Generate, explain, debug and refactor code with Pellux AI." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CodeStudio,
});

const ACTIONS = [
  { id: "generate", label: "Generate" },
  { id: "explain", label: "Explain" },
  { id: "debug", label: "Debug" },
  { id: "refactor", label: "Refactor" },
  { id: "tests", label: "Tests" },
  { id: "readme", label: "README" },
] as const;

const LANGUAGES = ["typescript", "javascript", "python", "go", "rust", "sql", "html", "css"];

function CodeStudio() {
  const [action, setAction] = useState<(typeof ACTIONS)[number]["id"]>("generate");
  const [language, setLanguage] = useState("typescript");
  const [filename, setFilename] = useState("example.ts");
  const [instruction, setInstruction] = useDraft("code-instruction");
  const [code, setCode] = useState("// paste code here\n");
  const [result, setResult] = useState("");

  const run = useMutation({
    mutationFn: () =>
      codeAssist({
        data: {
          action,
          filename,
          ...(instruction ? { instruction } : {}),
          ...(action === "generate" ? {} : { code }),
        },
      }),
    onSuccess: (data) => setResult(data.content),
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "The coding assistant failed."),
  });

  return (
    <div className="mx-auto max-w-7xl p-6">
      <PageHeader title="Code Studio" description="Ask Pellux AI to write, explain, or improve code." />

      <div className="mb-4 flex flex-wrap gap-2">
        {ACTIONS.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant={action === a.id ? "default" : "outline"}
            onClick={() => setAction(a.id)}
          >
            {a.label}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="filename">File name</Label>
              <Input id="filename" value={filename} onChange={(e) => setFilename(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="language">Language</Label>
              <select
                id="language"
                className="w-full rounded-md border border-input bg-background px-2 py-2 text-sm"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="instruction">Instruction</Label>
            <Textarea
              id="instruction"
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Write a debounce hook with TypeScript generics"
            />
          </div>
          <div className="overflow-hidden rounded-lg border border-border">
            <Editor
              height="360px"
              theme="vs-dark"
              language={language}
              value={code}
              onChange={(value) => setCode(value ?? "")}
              options={{ minimap: { enabled: false }, fontSize: 13 }}
            />
          </div>
          <Button className="w-full" onClick={() => run.mutate()} disabled={run.isPending}>
            {run.isPending ? <Loader2 className="size-4 animate-spin" /> : null}
            Run {ACTIONS.find((a) => a.id === action)?.label}
          </Button>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium">Result</h2>
            <Button
              size="sm"
              variant="outline"
              disabled={!result}
              onClick={() => {
                void navigator.clipboard.writeText(result);
                toast.success("Copied");
              }}
            >
              <Copy className="size-3.5" /> Copy
            </Button>
          </div>
          {result ? (
            <div className="prose prose-invert max-w-none text-sm">
              <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                {result}
              </Markdown>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Output appears here.</p>
          )}
        </div>
      </div>
    </div>
  );
}
