import { describe, it, expect } from 'vitest';
import { bannerEventSchema, bannerComparison, isTrackedBanner, bannerStats, recordBannerEvent } from './vibesave-banner-events.server';
const banner = {id:'banner',name:'Referral banner',display:'banner',snippet:'<a href="https://example.com"><img src="https://example.com/a.gif"></a>',placements:['home']};
describe('banner analytics',()=>{
 it('deduplicates displays and clicks without letting repeated impressions clear clicks',async()=>{
   const records=new Map();
   const db={from:()=>({upsert:async(row,options)=>{expect(options).toEqual({onConflict:'display_id',ignoreDuplicates:true});if(!records.has(row.display_id))records.set(row.display_id,{...row,clicked:false});return{};},update:patch=>({match:async keys=>{const row=records.get(keys.display_id);if(row&&row.banner_id===keys.banner_id&&row.placement===keys.placement)Object.assign(row,patch);return{};}})})};
   const event={displayId:'00000000-0000-4000-8000-000000000000',bannerId:'banner',placement:'home'};
   await recordBannerEvent(db,{...event,event:'click'});expect(records.size).toBe(0);
   await recordBannerEvent(db,{...event,event:'impression'});await recordBannerEvent(db,{...event,event:'impression'});expect(records.size).toBe(1);
   await recordBannerEvent(db,{...event,bannerId:'other',event:'click'});expect(records.get(event.displayId).clicked).toBe(false);
   await recordBannerEvent(db,{...event,event:'click'});await recordBannerEvent(db,{...event,event:'click'});await recordBannerEvent(db,{...event,event:'impression'});expect(records.get(event.displayId).clicked).toBe(true);expect(records.size).toBe(1);
 });
 it('accepts only bounded banner events and placements',()=>{expect(bannerEventSchema.safeParse({event:'click',displayId:'00000000-0000-4000-8000-000000000000',bannerId:'banner',placement:'home'}).success).toBe(true); for(const patch of [{event:'revenue'},{placement:'admin'},{bannerId:'x'.repeat(81)},{displayId:'bad'}])expect(bannerEventSchema.safeParse({event:'impression',displayId:'00000000-0000-4000-8000-000000000000',bannerId:'banner',placement:'home',...patch}).success).toBe(false);});
 it('tracks only image banners in enabled locations',()=>{expect(isTrackedBanner(banner,'home')).toBe(true);expect(isTrackedBanner(banner,'results')).toBe(false);expect(isTrackedBanner({...banner,display:'background'},'home')).toBe(false);expect(isTrackedBanner({...banner,snippet:banner.snippet+'<script></script>'},'home')).toBe(false);});
 it('calculates per-banner CTR and includes zero and removed banners',()=>{expect(bannerComparison([banner,{...banner,id:'empty',name:'Empty'}],[{banner_id:'banner',impressions:'200',clicks:'5'},{banner_id:'old',impressions:10,clicks:1}])).toEqual([{id:'banner',name:'Referral banner',impressions:200,clicks:5,ctr:2.5},{id:'old',name:'old (removed)',impressions:10,clicks:1,ctr:10},{id:'empty',name:'Empty',impressions:0,clicks:0,ctr:0}]);});
 it('bounds reporting periods and reports unavailable stats',async()=>{let args;const db={rpc:async(_,a)=>{args=a;return {data:[]}}};expect((await bannerStats(db,[banner],999)).days).toBe(30);expect(Date.now()-Date.parse(args.since_time)).toBeGreaterThanOrEqual(30*86400000);await expect(bannerStats({rpc:async()=>({error:true})},[],7)).rejects.toThrow('temporarily unavailable');});
});
