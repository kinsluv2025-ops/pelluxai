import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { deleteProject } from "@/lib/app.functions";

export function DeleteProjectDialog({
  projectId,
  projectName,
  onDeleted,
  trigger,
}: {
  projectId: string;
  projectName: string;
  onDeleted?: () => void;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: () => deleteProject({ data: { id: projectId } }),
    onSuccess: async () => {
      toast.success(`Deleted "${projectName}"`);
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["projects"] });
      onDeleted?.();
    },
    onError: (e: Error) => toast.error(e.message || "Could not delete project"),
  });
  const matches = typed.trim() === projectName.trim();

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setTyped(""); }}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="destructive"><Trash2 className="size-4" />Delete project</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete project</DialogTitle>
          <DialogDescription>
            This permanently deletes <span className="font-semibold text-foreground">{projectName}</span>, its files, history and published site. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-2"
          onSubmit={(e) => { e.preventDefault(); if (matches) remove.mutate(); }}
        >
          <label className="text-sm text-muted-foreground" htmlFor="confirm-project-name">
            Type <span className="font-mono font-semibold text-foreground">{projectName}</span> to confirm
          </label>
          <Input id="confirm-project-name" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={projectName} />
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={!matches || remove.isPending}>
              {remove.isPending && <Loader2 className="size-4 animate-spin" />}Delete project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
