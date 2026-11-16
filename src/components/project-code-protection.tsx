import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { getCodeProtection, saveCodeProtection } from "@/lib/code-protection.functions";

export function ProjectCodeProtection({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["code-protection", projectId], queryFn: () => getCodeProtection({ data: { projectId } }) });
  const [v, setV] = useState({ hideCode: true, blockCopy: true, obfuscatePublish: false });
  useEffect(() => { if (q.data) setV(q.data); }, [q.data]);
  const save = useMutation({
    mutationFn: () => saveCodeProtection({ data: { projectId, ...v } }),
    onSuccess: async () => { toast.success("Code protection saved"); await qc.invalidateQueries({ queryKey: ["code-protection", projectId] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  if (q.isLoading) return <Loader2 className="mx-auto my-4 size-5 animate-spin" />;
  const row = (key: keyof typeof v, title: string, desc: string) => (
    <div className="flex items-start justify-between gap-3 py-2">
      <div><p className="font-medium">{title}</p><p className="text-xs text-muted-foreground">{desc}</p></div>
      <Switch checked={v[key]} onCheckedChange={(c) => setV((s) => ({ ...s, [key]: c }))} />
    </div>
  );
  return (
    <div className="space-y-1 pt-3">
      {row("hideCode", "Hide code from others", "Only you can open the code, download the ZIP or push to GitHub.")}
      {row("blockCopy", "Block copying the project", "Marketplace visitors can use the live app but never get its files.")}
      {row("obfuscatePublish", "Make the live site harder to read", "Removes code maps and blocks right-click and view-source shortcuts on your published site.")}
      <p className="text-xs text-muted-foreground">A live website always sends some code to the browser, so no site can be 100% uncopyable.</p>
      <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
        {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}Save protection
      </Button>
    </div>
  );
}
