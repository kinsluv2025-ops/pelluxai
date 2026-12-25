import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { duplicateProject } from "@/lib/app.functions";
import { duplicateName, PROJECT_NAME_MAX } from "@/lib/project-duplicate";

export function DuplicateProjectDialog({
  projectId,
  projectName,
  trigger,
}: {
  projectId: string;
  projectName: string;
  trigger?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(() => duplicateName(projectName));
  const qc = useQueryClient();
  const navigate = useNavigate();
  const run = useServerFn(duplicateProject);
  const copy = useMutation({
    mutationFn: () => run({ data: { id: projectId, name: name.trim() } }),
    onSuccess: async (res) => {
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ["projects"] });
      toast.success(`Created "${res.name}" with ${res.fileCount} files`, {
        action: { label: "Open", onClick: () => void navigate({ to: "/build/$id", params: { id: res.projectId } }) },
      });
    },
    onError: (e: Error) => toast.error(e.message || "Could not duplicate the project."),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { if (copy.isPending) return; setOpen(v); if (v) setName(duplicateName(projectName)); }}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline"><Copy className="size-4" />Duplicate project</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplicate project</DialogTitle>
          <DialogDescription>
            Makes a separate copy of <span className="font-semibold text-foreground">{projectName}</span> that you can change without touching the original.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !copy.isPending) copy.mutate(); }}>
          <div className="space-y-1">
            <label className="text-sm text-muted-foreground" htmlFor="duplicate-project-name">Name of the copy</label>
            <Input id="duplicate-project-name" autoComplete="off" maxLength={PROJECT_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Copied: all files, description, icon and banner.</li>
            <li>Not copied: published link, custom domain, saved keys, connected services, app accounts and app data.</li>
            <li>The copy starts unpublished and without the original's Pellux Cloud backend. An app that was set up to talk to an outside service keeps talking to that same service.</li>
          </ul>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" disabled={copy.isPending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!name.trim() || copy.isPending}>
              {copy.isPending ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}Duplicate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
