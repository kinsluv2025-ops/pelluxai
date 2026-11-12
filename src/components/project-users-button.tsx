import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ProjectAdminPanel } from "@/components/project-admin-panel";
import { listProjectAccounts } from "@/lib/project-auth.functions";

/** Header button showing how many people signed up to this project's app; opens the users list. */
export function ProjectUsersButton({ projectId }: { projectId: string }) {
  const accounts = useQuery({
    queryKey: ["project-accounts", projectId],
    queryFn: () => listProjectAccounts({ data: { projectId } }),
  });
  const count = accounts.data?.length;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-auto shrink-0 gap-1 whitespace-nowrap px-3">
          <Users className="size-3.5" />Users{count !== undefined ? ` (${count})` : ""}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>App users</DialogTitle></DialogHeader>
        <ProjectAdminPanel projectId={projectId} />
      </DialogContent>
    </Dialog>
  );
}
