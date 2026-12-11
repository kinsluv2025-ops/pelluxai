import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, Loader2, RefreshCw, AlertCircle } from 'lucide-react';
import { Button } from './ui/button';
import { useEffect } from 'react';
import { checkProjectVerification } from '@/lib/project-verification.functions';

export function ProjectVerificationCheck({ projectId }: { projectId: string }) {
  const check = useServerFn(checkProjectVerification);
  const result = useMutation({ mutationFn: () => check({ data: { projectId } }) });
  useEffect(() => { result.mutate(); }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="space-y-3 border-b border-border pb-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium">Public verification &amp; install</h3>
      <Button variant="outline" size="sm" disabled={result.isPending} onClick={() => result.mutate()}>
        {result.isPending ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}Check live site
      </Button>
    </div>
    <div aria-live="polite" className="space-y-2 text-sm">
      {result.isPending && <p className="text-muted-foreground">Checking public page and saved files…</p>}
      {result.isError && <p role="alert" className="text-destructive">{result.error.message}</p>}
      {result.data && !result.isPending && <>
        <p className="text-xs text-muted-foreground">Checked {new Date(result.data.checkedAt).toLocaleString()} · HilltopAds approval is separate.</p>
        {result.data.checks.map((item, index) => <div key={index} className="flex min-w-0 items-start gap-2">
          {item.level === 'ok' ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <div className="min-w-0"><p className="break-all font-medium">{item.level === 'ok' ? 'Accessible' : item.level === 'warn' ? 'Not checked' : 'Failed'} · {item.name}</p><p className="text-muted-foreground">{item.detail}</p><a className="break-all text-primary underline" href={item.url} target="_blank" rel="noopener noreferrer">{item.url}</a></div>
        </div>)}
      </>}
    </div>
  </section>;
}
