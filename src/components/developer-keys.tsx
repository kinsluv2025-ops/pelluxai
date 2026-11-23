import { API_BASE } from "@/lib/site";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/api-keys.functions";

/** Personal keys that let your own software call Pellux AI from outside the app. */
export function DeveloperKeysPanel() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);

  const keys = useQuery({ queryKey: ["api-keys"], queryFn: () => listApiKeys() });

  const create = useMutation({
    mutationFn: () => createApiKey({ data: name.trim() ? { name: name.trim() } : {} }),
    onSuccess: async (row) => {
      setFresh(row.key);
      setName("");
      toast.success("API key created — copy it now.");
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Could not create the key."),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => revokeApiKey({ data: { id } }),
    onSuccess: async () => {
      toast.success("Key revoked");
      await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not revoke."),
  });

  const base = API_BASE;
  const endpoint = `${base}/chat/completions`;

  const active = (keys.data ?? []).filter((k) => !k.revoked_at);

  return (
    <section id="api-keys" className="scroll-mt-24 space-y-3 rounded-xl border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-medium">Developer API keys</h2>
        <p className="text-xs text-muted-foreground">
          Use a key to call Pellux AI from your own software. Treat it like a password.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-background p-3 text-xs">
        <p className="mb-1 font-medium">What every key unlocks</p>
        <ul className="space-y-0.5 text-muted-foreground">
          <li>💬 AI Chat &amp; Code — <code>/v1/chat/completions</code></li>
          <li>🖼️ AI Images — <code>/v1/images</code></li>
          <li>📹 Live voice &amp; video streaming — <code>/v1/livekit/token</code></li>
        </ul>
        <p className="mt-1 text-muted-foreground">
          One key works for all of them. Name separate keys to keep your apps organized.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ["💬 AI Chat", "AI Chat App"],
          ["📹 Live Streaming", "Live Voice & Video"],
          ["🚀 Universal", "All-in-one"],
        ].map(([label, value]) => (
          <Button key={value} type="button" size="sm" variant="outline" onClick={() => setName(value!)}>
            {label}
          </Button>
        ))}
      </div>

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Input
          className="max-w-xs"
          placeholder="Key name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="API key name"
        />
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <KeyRound className="size-4" />
          )}
          Create API key
        </Button>
      </form>

      {fresh && (
        <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
          <p className="text-xs font-medium">Copy this key now — it is shown only once.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-background px-2 py-1 font-mono text-xs">
              {fresh}
            </code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(fresh);
                toast.success("Copied");
              }}
            >
              <Copy className="size-3.5" /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <ul className="space-y-2">
        {active.length === 0 ? (
          <li className="text-xs text-muted-foreground">No keys yet.</li>
        ) : (
          active.map((k) => (
            <li
              key={k.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <div>
                <p className="font-medium">{k.name}</p>
                <div className="my-1 flex flex-wrap gap-1">
                  {["Chat ✓", "Images ✓", "Live streaming ✓"].map((t) => (
                    <span key={t} className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
                      {t}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {k.key_prefix}••••{k.last_four} · created{" "}
                  {new Date(k.created_at).toLocaleDateString()} ·{" "}
                  {k.last_used_at
                    ? `last used ${new Date(k.last_used_at).toLocaleString()}`
                    : "never used"}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate(k.id)}
              >
                <Trash2 className="size-3.5" /> Revoke
              </Button>
            </li>
          ))
        )}
      </ul>

      <div className="rounded-lg border border-border bg-background p-3">
        <p className="mb-1 text-xs font-medium">How to use it · <Link to="/docs/api" className="text-primary underline">Full API docs</Link></p>
        <pre className="overflow-auto text-[11px] leading-relaxed text-muted-foreground">
          {`# Chat
curl -X POST ${endpoint} \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{"role":"user","content":"Hello"}]}'

# Images
curl -X POST ${base}/images \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt":"A neon city at night","size":"1024x1024"}'

# Live voice & video streaming
curl -X POST ${base}/livekit/token \\
  -H "Authorization: Bearer YOUR_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"room":"call-room-1"}'`}
        </pre>
      </div>
    </section>
  );
}
