import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Copy, Loader2, Save, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getProject, saveProjectFile } from '@/lib/app.functions';
import { readCustomTags, updateCustomTags, validateRootTextFile, type TagSection } from '@/lib/project-custom-tags';

export function ProjectCustomTags({ projectId, adsense: showAdsense = true }: { projectId: string; adsense?: boolean }) {
  const load = useServerFn(getProject);
  const q = useQuery({ queryKey: ['project', projectId], queryFn: () => load({ data: { id: projectId } }) });
  if (q.isPending) return <Loader2 aria-label="Loading tags and files" className="size-4 animate-spin" />;
  if (q.isError) return <div className="space-y-2"><p className="text-sm text-destructive">Could not load tags and files.</p><Button onClick={() => void q.refetch()} variant="outline">Retry</Button></div>;
  return <TagEditor key={projectId} projectId={projectId} files={q.data.files} showAdsense={showAdsense} />;
}
function TagEditor({ projectId, files, showAdsense }: { projectId: string; files: { path: string; content: string }[]; showAdsense: boolean }) {
  const load = useServerFn(getProject);
  const save = useServerFn(saveProjectFile);
  const qc = useQueryClient();
  const html = files.find(f => f.path === 'index.html')?.content ?? '';
  const [verification, setVerification] = useState(() => readCustomTags(html, 'verification'));
  const [ads, setAds] = useState(() => readCustomTags(html, 'ads'));
  const [fileName, setFileName] = useState('');
  const [fileText, setFileText] = useState('');
  const [fileBase, setFileBase] = useState<string | null>(null);
  const [base, setBase] = useState({ verification: readCustomTags(html, 'verification'), ads: readCustomTags(html, 'ads') });
  const [notice, setNotice] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['project', projectId] });
  const tags = useMutation({
    mutationFn: async (section: TagSection) => {
      const fresh = await load({ data: { id: projectId } });
      const current = fresh.files.find(f => f.path === 'index.html');
      if (!current) throw new Error('Add a home page before saving tags.');
      if (readCustomTags(current.content, section) !== base[section]) throw new Error('These tags changed elsewhere. Reopen this panel before saving.');
      const code = section === 'verification' ? verification : ads;
      await save({ data: { projectId, path: 'index.html', content: updateCustomTags(current.content, section, code) } });
      return { section, code: code.trim() };
    },
    onSuccess: async ({ section, code }) => { setBase(v => ({ ...v, [section]: code })); setNotice(section === 'verification' ? 'Verification tags saved. Complete verification in HilltopAds.' : 'Ad code saved. Your ad network controls approval and ad delivery.'); toast.success('Saved'); await refresh(); },
    onError: e => toast.error(e instanceof Error ? e.message : 'Could not save.'),
  });
  const textFile = useMutation({
    mutationFn: async () => {
      validateRootTextFile(fileName, fileText);
      const fresh = await load({ data: { id: projectId } });
      const current = fresh.files.find(f => f.path === fileName);
      if ((current?.content ?? null) !== fileBase) throw new Error('This file already exists or changed elsewhere. Select it below before saving.');
      await save({ data: { projectId, path: fileName, content: fileText } });
      return fileText;
    },
    onSuccess: async content => { setFileBase(content); setNotice(`${fileName} saved at the root of your published domain.`); toast.success('Text file saved'); await refresh(); },
    onError: e => toast.error(e instanceof Error ? e.message : 'Could not save file.'),
  });
  const [pub, setPub] = useState('');
  const adsense = useMutation({
    mutationFn: async () => {
      const id = pub.trim().replace(/^ca-/, '');
      if (!/^pub-\d{10,20}$/.test(id)) throw new Error('Enter your AdSense publisher ID, like pub-1234567890123456.');
      const fresh = await load({ data: { id: projectId } });
      const home = fresh.files.find(f => f.path === 'index.html');
      if (!home) throw new Error('Add a home page before setting up AdSense.');
      const meta = `<meta name="google-adsense-account" content="ca-${id}">`;
      const script = `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-${id}" crossorigin="anonymous"></script>`;
      const v = readCustomTags(home.content, 'verification').split('\n').filter(l => l.trim() && !/google-adsense-account/i.test(l));
      const a = readCustomTags(home.content, 'ads').replace(/<script[^>]*adsbygoogle\.js[^>]*><\/script>\s*/gi, '').trim();
      const nv = [...v, meta].join('\n'), na = [a, script].filter(Boolean).join('\n');
      let html = updateCustomTags(home.content, 'verification', nv);
      html = updateCustomTags(html, 'ads', na);
      await save({ data: { projectId, path: 'index.html', content: html } });
      const adsTxt = fresh.files.find(f => f.path === 'ads.txt')?.content ?? '';
      const line = `google.com, ${id}, DIRECT, f08c47fec0942fa0`;
      const lines = adsTxt.split('\n').filter(l => l.trim() && !/^google\.com\s*,/i.test(l.trim()));
      await save({ data: { projectId, path: 'ads.txt', content: [...lines, line].join('\n') + '\n' } });
      return { nv, na };
    },
    onSuccess: async ({ nv, na }) => { setVerification(nv); setAds(na); setBase({ verification: nv, ads: na }); setNotice('AdSense added: meta tag, ad script and ads.txt saved. Now request review in AdSense.'); toast.success('AdSense saved'); await refresh(); },
    onError: e => toast.error(e instanceof Error ? e.message : 'Could not save AdSense.'),
  });
  const busy = tags.isPending || textFile.isPending || adsense.isPending;
  return <div className="min-w-0 space-y-6 py-3 text-sm">
    {showAdsense && <section className="space-y-2">
      <h3 className="font-medium">Google AdSense</h3>
      <label htmlFor="adsense-pub" className="block text-xs text-muted-foreground">Publisher ID (from AdSense → Account → Account information)</label>
      <Input id="adsense-pub" placeholder="pub-1234567890123456" value={pub} disabled={busy} onChange={e => setPub(e.target.value)} />
      <Button size="sm" disabled={busy || !html || !pub.trim()} onClick={() => adsense.mutate()}><Save className="size-4" />Set up AdSense</Button>
      <Button size="sm" variant="outline" className="ml-2" asChild><a href="https://adsense.google.com/" target="_blank" rel="noopener noreferrer">Open AdSense</a></Button>
      <p className="text-xs text-muted-foreground">Adds the AdSense meta tag, the ad script and the ads.txt line in one step.</p>
    </section>}
    <section className={showAdsense ? "space-y-2 border-t border-border pt-4" : "space-y-2"}>
      <h3 className="font-medium">Verification tags (any ad network)</h3>
      <label htmlFor="verification-tags" className="block text-xs text-muted-foreground">Verification meta tags</label>
      <Textarea id="verification-tags" className="min-h-28 font-mono text-xs" value={verification} disabled={busy} onChange={e => setVerification(e.target.value)} />
      <Button size="sm" disabled={busy || !html} onClick={() => tags.mutate('verification')}><Save className="size-4" />Save meta tags</Button>
      <Button size="sm" variant="outline" className="ml-2" asChild><a href="https://hilltopads.com/" target="_blank" rel="noopener noreferrer">Open HilltopAds</a></Button>
    </section>
    <section className="space-y-2 border-t border-border pt-4">
      <h3 className="font-medium">Ad code</h3>
      <Button size="sm" variant="outline" asChild disabled={busy}><label className="cursor-pointer"><Upload className="size-4" />Upload ad code<input aria-label="Upload ad code" type="file" accept=".txt,.html,text/plain,text/html" className="sr-only" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        try { if (file.size > 100_000) throw new Error('Ad code must be 100 KB or smaller.'); const code = await file.text(); updateCustomTags(html, 'ads', code); setAds(code); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not read ad code.'); }
      }} /></label></Button>
      <label htmlFor="ad-code" className="block text-xs text-muted-foreground">Ad snippets — HilltopAds, Adsterra or any other network (paste several, one after another)</label>
      <Textarea id="ad-code" className="min-h-28 font-mono text-xs" value={ads} disabled={busy} onChange={e => setAds(e.target.value)} />
      <Button size="sm" disabled={busy || !html} onClick={() => tags.mutate('ads')}><Save className="size-4" />Save ad code</Button>
    </section>
    <section className="space-y-2 border-t border-border pt-4">
      <h3 className="font-medium">Root text files</h3>
      <Button size="sm" variant="outline" asChild disabled={busy}><label className="cursor-pointer"><Upload className="size-4" />Upload .txt file<input aria-label="Upload verification file" type="file" accept=".txt,text/plain" className="sr-only" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        try { if (file.size > 100_000) throw new Error('Text files must be 100 KB or smaller.'); const text = await file.text(); validateRootTextFile(file.name, text); setFileName(file.name); setFileText(text); setFileBase(null); } catch (err) { toast.error(err instanceof Error ? err.message : 'Could not read file.'); }
      }} /></label></Button>
      <label className="block text-xs text-muted-foreground" htmlFor="root-file-name">File name</label>
      <Input id="root-file-name" placeholder="ads.txt" value={fileName} disabled={busy} onChange={e => { setFileName(e.target.value); setFileBase(null); }} />
      <label className="block text-xs text-muted-foreground" htmlFor="root-file-content">File contents</label>
      <Textarea id="root-file-content" className="min-h-28 font-mono text-xs" value={fileText} disabled={busy} onChange={e => setFileText(e.target.value)} />
      <Button size="sm" disabled={busy || !fileName} onClick={() => textFile.mutate()}><Save className="size-4" />Save text file</Button>
      <ul className="divide-y divide-border">{files.filter(f => /^[^/]+\.txt$/.test(f.path)).map(f => <li key={f.path} className="flex min-w-0 items-center gap-2 py-2"><Button className="min-w-0 flex-1 justify-start truncate" variant="ghost" size="sm" disabled={busy} onClick={() => { setFileName(f.path); setFileText(f.content); setFileBase(f.content); }}><span className="truncate">/{f.path}</span></Button><Button size="icon" variant="ghost" aria-label={`Copy ${f.path} contents`} onClick={async () => { try { await navigator.clipboard.writeText(f.content); toast.success('Copied'); } catch { toast.error('Could not copy.'); } }}><Copy className="size-4" /></Button></li>)}</ul>
    </section>
    {notice && <p role="status" className="text-xs text-primary">{notice}</p>}
  </div>;
}
