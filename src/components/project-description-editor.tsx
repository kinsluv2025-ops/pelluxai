import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { generateProjectDescription } from '@/lib/app.functions';

export function ProjectDescriptionEditor({ projectId, name, value, onChange, disabled = false }: {
  projectId: string; name: string; value: string; onChange: (value: string) => void; disabled?: boolean;
}) {
  const generate = useServerFn(generateProjectDescription);
  const mutation = useMutation({
    mutationFn: () => generate({ data: { projectId, name, description: value } }),
    onSuccess: (result) => { onChange(result.description); toast.success('Description generated. Review it, then save.'); },
    onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not generate description.'),
  });
  return <div className="space-y-2">
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">Shared-link description</span>
      <Textarea aria-label="Shared-link description" value={value} maxLength={500} rows={3}
        disabled={disabled || mutation.isPending} onChange={(event) => onChange(event.target.value)} />
    </label>
    <Button type="button" size="sm" variant="outline" disabled={disabled || mutation.isPending || !name.trim()}
      onClick={() => mutation.mutate()}>
      {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
      {mutation.isPending ? 'Generating description…' : 'Generate description'}
    </Button>
    <p className="text-xs text-muted-foreground">Used in shared-link previews, not added to your page. AI generation uses credits.</p>
  </div>;
}
