import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2 } from 'lucide-react';
import { listProjects } from '@/lib/app.functions';
import { Button } from '@/components/ui/button';
import { ProjectCustomTags } from '@/components/project-custom-tags';
import { ProjectVerificationCheck } from '@/components/project-verification-check';

export function AdminProjectTags() {
  const list = useServerFn(listProjects);
  const q = useQuery({ queryKey: ['projects'], queryFn: () => list() });
  const [selected, setSelected] = useState('');
  const id = selected || q.data?.find(p => /vibesave/i.test(p.name))?.id || q.data?.[0]?.id;
  if (q.isPending) return <Loader2 aria-label="Loading projects" className="size-4 animate-spin" />;
  if (q.isError) return <div><p>Could not load your projects.</p><Button variant="outline" onClick={() => void q.refetch()}>Retry</Button></div>;
  return <section className="mx-auto max-w-2xl space-y-4">
    <h2 className="text-lg font-semibold">Ads · HilltopAds & Adsterra</h2>
    <label htmlFor="ad-project" className="block text-sm">Project</label>
    <select id="ad-project" value={id ?? ''} onChange={e => setSelected(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
      {q.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    {id ? <div key={id} className="space-y-4"><ProjectVerificationCheck projectId={id} /><ProjectCustomTags projectId={id} adsense={false} /></div> : <p className="text-sm text-muted-foreground">No projects yet.</p>}
  </section>;
}
