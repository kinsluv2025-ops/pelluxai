import { z } from 'zod';
export const bannerEventSchema = z.object({ event: z.enum(['impression', 'click']), displayId: z.string().uuid(), bannerId: z.string().min(1).max(80), placement: z.enum(['home', 'results', 'download']), device: z.enum(['phone','tablet','desktop','unknown']).optional() });
export function isTrackedBanner(network: { display?: string; snippet: string; placements: string[] }, placement: string) {
  return network.display === 'banner' && network.placements.includes(placement) && /<a\b[^>]*>[\s\S]*?<img\b/i.test(network.snippet) && !/<script\b/i.test(network.snippet);
}
export function bannerComparison(networks: Array<{ id: string; name: string; display?: string; snippet: string; placements: string[] }>, counts: Array<{ banner_id: string; impressions: number | string; clicks: number | string }>) {
  const ids = new Set(networks.filter(n => n.display === 'banner').map(n => n.id));
  counts.forEach(r => ids.add(r.banner_id));
  return [...ids].map(id => { const row = counts.find(r => r.banner_id === id); const impressions = Number(row?.impressions ?? 0), clicks = Number(row?.clicks ?? 0); return { id, name: networks.find(n => n.id === id)?.name ?? `${id} (removed)`, impressions, clicks, ctr: impressions ? Math.round(clicks / impressions * 10000) / 100 : 0 }; }).sort((a,b) => b.impressions - a.impressions);
}
export function detectBannerDevice(userAgent: string): 'phone' | 'tablet' | 'desktop' | 'unknown' {
  if (!userAgent || /bot|crawler|spider/i.test(userAgent)) return 'unknown';
  if (/ipad|tablet|silk|android(?!.*mobile)/i.test(userAgent)) return 'tablet';
  if (/iphone|ipod|android.*mobile|windows phone/i.test(userAgent)) return 'phone';
  return /windows|macintosh|linux|cros/i.test(userAgent) ? 'desktop' : 'unknown';
}
type Breakdown = { banner_id: string; device: string; placement: string; impressions: number | string; clicks: number | string };
export function bannerBreakdownComparison(networks: Parameters<typeof bannerComparison>[0], rows: Breakdown[]) {
  const totals = new Map<string, {banner_id:string;impressions:number;clicks:number}>();
  for (const r of rows) { const total = totals.get(r.banner_id) ?? {banner_id:r.banner_id,impressions:0,clicks:0}; total.impressions += Number(r.impressions); total.clicks += Number(r.clicks); totals.set(r.banner_id,total); }
  return bannerComparison(networks,[...totals.values()]).map(banner => {
    const own = rows.filter(r=>r.banner_id===banner.id);
    const summarize = (dimension: 'device' | 'placement', keys: string[]) => keys.map(id => {
      const group = own.filter(r=>r[dimension]===id);
      const impressions = group.reduce((sum,r)=>sum+Number(r.impressions),0), clicks = group.reduce((sum,r)=>sum+Number(r.clicks),0);
      return {id,impressions,clicks,ctr:impressions ? Math.round(clicks/impressions*10000)/100 : 0};
    });
    return {...banner,devices:summarize('device',['phone','tablet','desktop','unknown']),placements:summarize('placement',['home','results','download'])};
  });
}
export async function bannerStats(db: any, networks: Parameters<typeof bannerComparison>[0], days: number) {
  const boundedDays = [7,30,90].includes(days) ? days : 30;
  const { data, error } = await db.rpc('vibesave_banner_breakdowns', { since_time: new Date(Date.now() - boundedDays * 86400000).toISOString() });
  if (error) throw new Error('Banner analytics are temporarily unavailable. Try again.');
  return { days: boundedDays, banners: bannerBreakdownComparison(networks, data ?? []) };
}

/** One row per anonymous display: retries cannot add impressions or clear an existing click. */
export async function recordBannerEvent(db: any, event: z.infer<typeof bannerEventSchema>) {
  const table = db.from('vibesave_banner_displays');
  return event.event === 'impression'
    ? await table.upsert({ display_id: event.displayId, banner_id: event.bannerId, placement: event.placement, device: event.device ?? 'unknown' }, { onConflict: 'display_id', ignoreDuplicates: true })
    : await table.update({ clicked: true }).match({ display_id: event.displayId, banner_id: event.bannerId, placement: event.placement });
}
