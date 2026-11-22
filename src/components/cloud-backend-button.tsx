import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getCloudBackend, provisionCloudBackend } from "@/lib/cloud-backend.functions";

/** On-demand backend: only created when the owner asks for it. */
export function CloudBackendButton({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const info = useQuery({
    queryKey: ["cloud-backend", projectId],
    queryFn: () => getCloudBackend({ data: { projectId } }),
    enabled: open,
    refetchInterval: (q) => (q.state.data?.status === "starting" ? 8000 : false),
  });
  const create = useMutation({
    mutationFn: () => provisionCloudBackend({ data: { projectId } }),
    onSuccess: () => { toast.success("Backend is starting (1–2 minutes)"); qc.invalidateQueries({ queryKey: ["cloud-backend", projectId] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not start backend"),
  });
  const s = info.data?.status;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2"><Cloud className="h-4 w-4" /> Cloud backend</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cloud backend</DialogTitle>
          <DialogDescription>Give this app its own sign-in, database and file storage. Created only when you need it.</DialogDescription>
        </DialogHeader>
        {info.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
        {s === "none" && (
          info.data?.configured
            ? <Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Enable backend</Button>
            : <p className="text-sm text-muted-foreground">Backend setup isn't turned on for Pellux yet.</p>
        )}
        {s === "starting" && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" /> Starting your backend… this takes 1–2 minutes.</p>}
        {s === "ready" && <p className="text-sm">Connected. Your app's code is wired up — ask the AI to add sign-in or save data.</p>}
      </DialogContent>
    </Dialog>
  );
}
