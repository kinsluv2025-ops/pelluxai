import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ProjectAiKeySettings } from "@/components/project-ai-key-settings";
import { deleteProjectSecret, listProjectSecrets, saveProjectSecret } from "@/lib/project-secrets.functions";
import { SECRET_NAME_RE, normalizeSecretName } from "@/lib/secret-name";

const PRESETS = ["OPENAI_API_KEY", "GEMINI_API_KEY", "STRIPE_SECRET_KEY", "RESEND_API_KEY", "LBANK_API_KEY", "LBANK_SECRET_KEY"];

/** Lovable-style "Secrets" button: owners save any API key; values stay server-side and only show masked. */
export function ProjectSecretsButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const list = useQuery({ queryKey: ["project-secrets", projectId], queryFn: () => listProjectSecrets({ data: { projectId } }), enabled: open });
  const refresh = () => qc.invalidateQueries({ queryKey: ["project-secrets", projectId] });
  const save = useMutation({
    mutationFn: () => saveProjectSecret({ data: { projectId, name, value } }),
    onSuccess: async () => { toast.success(`${name} saved`); setName(""); setValue(""); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save."),
  });
  const del = useMutation({
    mutationFn: (n: string) => deleteProjectSecret({ data: { projectId, name: n } }),
    onSuccess: async (_r, n) => { toast.success(`${n} removed`); await refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove."),
  });
  const validName = SECRET_NAME_RE.test(name);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="outline" className="size-8" title="API keys & secrets" aria-label="API keys & secrets">
          <KeyRound className="size-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="size-4" /> API keys & secrets</DialogTitle>
          <DialogDescription>Saved privately on Pellux. Never shown to visitors or put in your app's code.</DialogDescription>
        </DialogHeader>

        <form className="space-y-2 rounded-lg border border-border p-3" onSubmit={(e) => { e.preventDefault(); if (validName && value.trim()) save.mutate(); }}>
          <Input placeholder="NAME, e.g. STRIPE_SECRET_KEY" value={name} onChange={(e) => setName(normalizeSecretName(e.target.value))} aria-label="Key name" className="font-mono text-xs" />
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <button key={p} type="button" onClick={() => setName(p)} className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground">{p}</button>
            ))}
          </div>
          <div className="relative">
            <Input type={show ? "text" : "password"} placeholder="Paste the key value" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" aria-label="Key value" className="pr-9" />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide" : "Show"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <Button type="submit" size="sm" disabled={!validName || !value.trim() || save.isPending}>
            {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}Save key
          </Button>
        </form>

        <div className="space-y-2">
          <p className="text-sm font-medium">Saved keys</p>
          {list.isLoading && <Loader2 className="size-4 animate-spin" />}
          {list.data?.length === 0 && <p className="text-xs text-muted-foreground">No keys yet.</p>}
          {list.data?.map((s: { name: string; preview: string; updatedAt: string }) => (
            <div key={s.name} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono font-medium">{s.name}</p>
                <p className="font-mono text-muted-foreground">{s.preview} · {new Date(s.updatedAt).toLocaleDateString()}</p>
              </div>
              <Button size="icon" variant="ghost" className="size-7" title="Replace" aria-label={`Replace ${s.name}`} onClick={() => { setName(s.name); setValue(""); }}>
                <Pencil className="size-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="size-7" title="Remove" aria-label={`Remove ${s.name}`} disabled={del.isPending} onClick={() => { if (confirm(`Remove ${s.name}?`)) del.mutate(s.name); }}>
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        </div>

        <details className="rounded-md border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">AI keys for your app's chat</summary>
          <ProjectAiKeySettings projectId={projectId} />
        </details>
      </DialogContent>
    </Dialog>
  );
}
