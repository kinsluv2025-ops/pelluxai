import { z } from 'zod';
export const bannerEventSchema = z.object({ event: z.enum(['impression', 'click']), displayId: z.string().uuid(), bannerId: z.string().min(1).max(80), placement: z.enum(['home', 'results', 'download']) });
export function isTrackedBanner(network: { display?: string; snippet: string; placements: string[] }, placement: string) {
  return network.display === 'banner' && network.placements.includes(placement) && /<a\b[^>]*>[\s\S]*?<img\b/i.test(network.snippet) && !/<script\b/i.test(network.snippet);
}
export function bannerComparison(networks: Array<{ id: string; name: string; display?: string; snippet: string; placements: string[] }>, counts: Array<{ banner_id: string; impressions: number | string; clicks: number | string }>) {
  const ids = new Set(networks.filter(n => n.display === 'banner').map(n => n.id));
  counts.forEach(r => ids.add(r.banner_id));
  return [...ids].map(id => { const row = counts.find(r => r.banner_id === id); const impressions = Number(row?.impressions ?? 0), clicks = Number(row?.clicks ?? 0); return { id, name: networks.find(n => n.id === id)?.name ?? `${id} (removed)`, impressions, clicks, ctr: impressions ? Math.round(clicks / impressions * 10000) / 100 : 0 }; }).sort((a,b) => b.impressions - a.impressions);
}
export async function bannerStats(db: any, networks: Parameters<typeof bannerComparison>[0], days: number) {
  const boundedDays = [7,30,90].includes(days) ? days : 30;
  const { data, error } = await db.rpc('vibesave_banner_stats', { since_time: new Date(Date.now() - boundedDays * 86400000).toISOString() });
  if (error) throw new Error('Banner analytics are temporarily unavailable. Try again.');
  return { days: boundedDays, banners: bannerComparison(networks, data ?? []) };
}

/** One row per anonymous display: retries cannot add impressions or clear an existing click. */
export async function recordBannerEvent(db: any, event: z.infer<typeof bannerEventSchema>) {
  const table = db.from('vibesave_banner_displays');
  return event.event === 'impression'
    ? await table.upsert({ display_id: event.displayId, banner_id: event.bannerId, placement: event.placement }, { onConflict: 'display_id', ignoreDuplicates: true })
    : await table.update({ clicked: true }).match({ display_id: event.displayId, banner_id: event.bannerId, placement: event.placement });
}
