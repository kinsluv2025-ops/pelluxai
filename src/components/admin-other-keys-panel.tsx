import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminListOtherKeys, adminSetOtherKey } from "@/lib/admin.functions";

/** Add any other API key by name. Values are write-only; only a masked preview is shown. */
export function AdminOtherKeysPanel() {
  const qc = useQueryClient();
  const list = useServerFn(adminListOtherKeys);
  const setKey = useServerFn(adminSetOtherKey);
  const keys = useQuery({ queryKey: ["admin", "other-keys"], queryFn: () => list() });
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: (d: { name: string; apiKey?: string; note?: string; clear?: boolean }) => setKey({ data: d }),
    onSuccess: async (_r, d) => {
      toast.success(d.clear ? "Key removed" : "Key saved");
      if (!d.clear) { setValue(""); setName(""); setNote(""); }
      await qc.invalidateQueries({ queryKey: ["admin", "other-keys"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Not permitted."),
  });

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">Other API keys</h2>
      <form
        className="grid gap-2 rounded-xl border border-border bg-card p-4"
        onSubmit={(e) => { e.preventDefault(); save.mutate(note ? { name, apiKey: value, note } : { name, apiKey: value }); }}
      >
        <p className="text-xs text-muted-foreground">Add any key by name. Saving an existing name replaces its value.</p>
        <Input placeholder="Name, e.g. MY_SERVICE_KEY" value={name} onChange={(e) => setName(e.target.value)} aria-label="Key name" />
        <Input type="password" autoComplete="off" placeholder="Key value" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Key value" />
        <Input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Key note" />
        <div><Button type="submit" size="sm" disabled={!name.trim() || value.trim().length < 3 || save.isPending}>Save key</Button></div>
      </form>
      {(keys.data ?? []).map((k) => (
        <div key={k.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{k.name}</p>
            {k.note && <p className="truncate text-xs text-muted-foreground">{k.note}</p>}
            <code className="text-xs">{k.preview}</code>
          </div>
          <Button size="sm" variant="outline" className="shrink-0" disabled={save.isPending} onClick={() => save.mutate({ name: k.name, clear: true })}>Remove</Button>
        </div>
      ))}
    </section>
  );
}
