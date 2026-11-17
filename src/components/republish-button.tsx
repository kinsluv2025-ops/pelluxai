import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getPublishState, publishProject } from "@/lib/project-build.functions";

export function RepublishButton({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient();
  const state = useQuery({
    queryKey: ["publish-state", projectId],
    queryFn: () => getPublishState({ data: { projectId } }),
  });
  const republish = useMutation({
    mutationFn: () => publishProject({ data: { projectId, slug: state.data?.slug ?? "" } }),
    onSuccess: async () => {
      toast.success("Republished — your live site is updated");
      await queryClient.invalidateQueries({ queryKey: ["publish-state", projectId] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not republish."),
  });
  if (!state.data?.isPublished || !state.data.slug) return null;
  return (
    <Button size="sm" onClick={() => republish.mutate()} disabled={republish.isPending} title="Republish">
      {republish.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      Republish
    </Button>
  );
}
