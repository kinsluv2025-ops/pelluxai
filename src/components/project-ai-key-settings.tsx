import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getProjectAiKeyStatus, saveProjectAiKey } from "@/lib/project-ai-key.functions";

const SNIPPET = `// Inside your project (user must be signed in)
const reply = await window.pelluxAI.chat([
  { role: "user", content: "Hello!" },
]);
console.log(reply);`;

type Provider = "lovable" | "openai" | "gemini" | "grok";
const PROVIDERS: { id: Provider; label: string; hint: string; placeholder: string }[] = [
  { id: "lovable", label: "Lovable API key", hint: "Used by default for AI chat in this project's app.", placeholder: "Paste your Lovable API key" },
  { id: "openai", label: "OpenAI API key", hint: "From platform.openai.com → API keys. Starts with sk-.", placeholder: "sk-..." },
  { id: "gemini", label: "Google Gemini API key", hint: "From aistudio.google.com → Get API key.", placeholder: "AIza..." },
  { id: "grok", label: "Grok (xAI) API key", hint: "From console.x.ai → API keys. Starts with xai-.", placeholder: "xai-..." },
];

/** Project owner saves AI provider keys; the project's app uses them through Pellux without seeing them. */
export function ProjectAiKeySettings({ projectId }: { projectId: string }) {
  const status = useQuery({ queryKey: ["project-ai-key", projectId], queryFn: () => getProjectAiKeyStatus({ data: { projectId } }) });
  return (
    <div className="space-y-4 pt-3 text-sm">
      <p className="text-xs text-muted-foreground">
        Keys stay private on Pellux and are never sent to visitors. Each one is checked before it is saved.
      </p>
      {PROVIDERS.map((p) => (
        <KeyRow key={p.id} projectId={projectId} provider={p} configured={Boolean(status.data?.[p.id])} />
      ))}
      <div className="space-y-1 rounded-lg border border-border bg-background p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-medium">Use it in your app</span>
          <button
            type="button"
            className="flex items-center gap-1 text-muted-foreground hover:text-primary"
            onClick={() => {
              void navigator.clipboard.writeText(SNIPPET);
              toast.success("Copied");
            }}
          >
            <Copy className="size-3" /> Copy
          </button>
        </div>
        <pre className="overflow-x-auto whitespace-pre font-mono text-muted-foreground">{SNIPPET}</pre>
        <p className="text-muted-foreground">To pick a provider, add {"{ provider: \"openai\" }"} , {"{ provider: \"gemini\" }"} or {"{ provider: \"grok\" }"} as the second argument.</p>
        <p className="text-muted-foreground">Only people signed in to this project's app can use it. Usage is billed to the account of the key that is used.</p>
      </div>
    </div>
  );
}

function KeyRow({ projectId, provider, configured }: { projectId: string; provider: (typeof PROVIDERS)[number]; configured: boolean }) {
  const qc = useQueryClient();
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const save = useMutation({
    mutationFn: (apiKey: string | null) => saveProjectAiKey({ data: { projectId, apiKey, provider: provider.id } }),
    onSuccess: async (r) => {
      setKey("");
      toast.success(r.configured ? `${provider.label} saved and checked` : `${provider.label} removed`);
      await qc.invalidateQueries({ queryKey: ["project-ai-key", projectId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the key."),
  });
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div>
        <p className="flex items-center gap-2 font-medium">
          <KeyRound className="size-4" /> {provider.label}
          {configured && (
            <span className="flex items-center gap-1 text-xs text-primary">
              <CheckCircle2 className="size-3.5" /> Saved
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground">{provider.hint}</p>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (key.trim()) save.mutate(key.trim());
        }}
      >
        <div className="relative flex-1">
          <Input
            type={show ? "text" : "password"}
            placeholder={configured ? "Enter a new key to replace it" : provider.placeholder}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            aria-label={provider.label}
            className="pr-9"
          />
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide key" : "Show key"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <Button type="submit" size="sm" disabled={save.isPending || key.trim().length < 20}>
          {save.isPending && <Loader2 className="size-4 animate-spin" />}Save
        </Button>
      </form>
      {configured && (
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate(null)}>
          Remove key
        </Button>
      )}
    </div>
  );
}
