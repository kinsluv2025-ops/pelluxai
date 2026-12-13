import { describe, it, expect } from 'vitest';
import { bannerEventSchema, bannerComparison, isTrackedBanner, bannerStats, recordBannerEvent, detectBannerDevice, bannerBreakdownComparison } from './vibesave-banner-events.server';
const banner = {id:'banner',name:'Referral banner',display:'banner',snippet:'<a href="https://example.com"><img src="https://example.com/a.gif"></a>',placements:['home']};
describe('banner analytics',()=>{
 it('classifies phone, tablet, desktop and unknown user agents without saving them',()=>{
   for(const [ua,device] of [['Mozilla iPhone Mobile','phone'],['Mozilla Android Mobile','phone'],['Mozilla iPad','tablet'],['Mozilla Android Chrome','tablet'],['Mozilla Windows NT','desktop'],['Mozilla Macintosh','desktop'],['','unknown'],['Googlebot','unknown']])expect(detectBannerDevice(ua)).toBe(device);
 });
 it('rejects unsupported device categories and accepts legacy reports',()=>{
   const event={event:'impression',displayId:'00000000-0000-4000-8000-000000000000',bannerId:'banner',placement:'home'};
   expect(bannerEventSchema.safeParse(event).success).toBe(true);
   for(const device of ['phone','tablet','desktop','unknown'])expect(bannerEventSchema.safeParse({...event,device}).success).toBe(true);
   expect(bannerEventSchema.safeParse({...event,device:'personal-user-agent'}).success).toBe(false);
 });
 it('sums device and placement groups exactly once and calculates their CTR',()=>{
   const rows=[{banner_id:'banner',device:'phone',placement:'home',impressions:'100',clicks:'4'},{banner_id:'banner',device:'phone',placement:'results',impressions:50,clicks:1},{banner_id:'banner',device:'tablet',placement:'download',impressions:25,clicks:2},{banner_id:'banner',device:'unknown',placement:'home',impressions:25,clicks:0}];
   const [result]=bannerBreakdownComparison([banner],rows);
   expect(result.impressions).toBe(200);expect(result.clicks).toBe(7);expect(result.ctr).toBe(3.5);
   expect(result.devices).toEqual([{id:'phone',impressions:150,clicks:5,ctr:3.33},{id:'tablet',impressions:25,clicks:2,ctr:8},{id:'desktop',impressions:0,clicks:0,ctr:0},{id:'unknown',impressions:25,clicks:0,ctr:0}]);
   expect(result.placements).toEqual([{id:'home',impressions:125,clicks:4,ctr:3.2},{id:'results',impressions:50,clicks:1,ctr:2},{id:'download',impressions:25,clicks:2,ctr:8}]);
   expect(result.devices.reduce((n,r)=>n+r.impressions,0)).toBe(result.impressions);expect(result.placements.reduce((n,r)=>n+r.clicks,0)).toBe(result.clicks);
   expect(bannerBreakdownComparison([banner],[])[0].devices.every(r=>r.impressions===0&&r.ctr===0)).toBe(true);
 });
 it('keeps the impression device when a click or repeated impression reports a different device',async()=>{
   let saved;
   const db={from:()=>({upsert:async row=>{saved ||= row;return{};},update:patch=>({match:async()=>{Object.assign(saved,patch);return{};}})})};
   const event={displayId:'00000000-0000-4000-8000-000000000000',bannerId:'banner',placement:'home'};
   await recordBannerEvent(db,{...event,event:'impression',device:'tablet'});await recordBannerEvent(db,{...event,event:'impression',device:'phone'});await recordBannerEvent(db,{...event,event:'click',device:'desktop'});expect(saved.device).toBe('tablet');expect(saved.clicked).toBe(true);
 });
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
