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

/** Project owner saves a Lovable API key; the project's app uses it through Pellux without seeing it. */
export function ProjectAiKeySettings({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const status = useQuery({ queryKey: ["project-ai-key", projectId], queryFn: () => getProjectAiKeyStatus({ data: { projectId } }) });
  const save = useMutation({
    mutationFn: (apiKey: string | null) => saveProjectAiKey({ data: { projectId, apiKey } }),
    onSuccess: async (r) => {
      setKey("");
      toast.success(r.configured ? "Lovable key saved and checked" : "Lovable key removed");
      await qc.invalidateQueries({ queryKey: ["project-ai-key", projectId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the key."),
  });
  const configured = Boolean(status.data?.configured);

  return (
    <div className="space-y-3 pt-3 text-sm">
      <div>
        <p className="flex items-center gap-2 font-medium">
          <KeyRound className="size-4" /> Lovable API key
          {configured && (
            <span className="flex items-center gap-1 text-xs text-primary">
              <CheckCircle2 className="size-3.5" /> Saved
            </span>
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          Lets this project's app use AI chat with your own Lovable key. The key stays private and is never sent to visitors.
        </p>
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
            placeholder={configured ? "Enter a new key to replace it" : "Paste your Lovable API key"}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            aria-label="Lovable API key"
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
        <p className="text-muted-foreground">Only people signed in to this project's app can use it. Usage is billed to your Lovable account.</p>
      </div>
    </div>
  );
}
