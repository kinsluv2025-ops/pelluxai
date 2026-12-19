/** Virtual replacement only: never saved to the imported source or used when publishing. */
export const GHD_PREVIEW_PROJECT_ID = "f36f23f3-9d18-4a2f-afd3-97bc311a6938";
/** Imported trading-bot projects without their own backend address use the same local-only demo client. */
/** Ghdtrade one (link name giftedone): its saved frontend talks to the live Pellux runner, so the editor must use the demo. */
export const GHDTRADE_ONE_PROJECT_ID = "251ad423-3c6b-4c0d-9bb1-20a19ad38453";
export const DEMO_PREVIEW_PROJECT_IDS = new Set([GHD_PREVIEW_PROJECT_ID, GHDTRADE_ONE_PROJECT_ID]);
export const GHD_PREVIEW_CLIENT = `
const key="ghdtrading-demo";
const defaults={symbol:"ghd_usdt",spread:"0.002",qty:"10",is_running:"false",tick_interval:"10"};
const user={id:"preview-demo",email:"demo@example.invalid",user_metadata:{display_name:"Preview demo"}};
const session={user};
function read(){try{return JSON.parse(localStorage.getItem(key)||"null")||{config:defaults}}catch{return {config:defaults}}}
function write(state){localStorage.setItem(key,JSON.stringify(state))}
const stats=Array.from({length:12},(_,i)=>({id:i+1,timestamp:new Date(Date.now()-i*60000).toISOString(),position:100+i,pnl:2.5+i/10,spread:0.002,status:"demo",symbol:"ghd_usdt",buy_price:0.00998,sell_price:0.01002}));
function from(table){
 let rows=null,filters=[],count=100;
 const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},order(){return q},limit(n){count=n;return q},upsert(r){rows=Array.isArray(r)?r:[r];return q},
 then(resolve,reject){try{
  const state=read();
  if(rows && table==="bot_config"){state.config={...state.config};for(const r of rows)state.config[r.config_key]=r.config_value;write(state)}
  let data=table==="bot_config"?Object.entries(state.config).map(([config_key,config_value])=>({user_id:user.id,config_key,config_value})):table==="bot_stats"?stats:[];
  data=data.filter(r=>filters.every(f=>f(r))).slice(0,count);
  return Promise.resolve({data,error:null}).then(resolve,reject);
 }catch(error){return Promise.reject(error).then(resolve,reject)}}};return q;
}
const channel={on(){return channel},subscribe(){return channel},unsubscribe(){}};
export const supabase={demoPreview:true,from,channel:()=>channel,removeChannel(){},rpc:async()=>({data:[],error:null}),auth:{
 getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user},error:null}),
 onAuthStateChange(cb){queueMicrotask(()=>cb("SIGNED_IN",session));return {data:{subscription:{unsubscribe(){}}}}},
 signOut:async()=>({error:null})
},functions:{async invoke(name,options){
 const state=read();
 if(name.endsWith("/start")||name.endsWith("/stop")){state.config={...state.config,is_running:String(name.endsWith("/start"))};write(state)}
 if(name==="proxy-ip-check")return {data:{ok:false,error:"No live proxy in demo preview"},error:null};
 const action=options?.body?.action;
 if(name==="bot-control"&&action==="set-config"){const v=options.body.config||{};state.config={...state.config,...v};delete state.config.proxy_ip;state.proxyAddress=v.proxy_enabled==="true"?"Sample static proxy":null;write(state);return {data:{ok:true},error:null}}
 if(name==="bot-control"&&action==="get-config")return {data:{proxy:{enabled:state.config.proxy_enabled==="true",configured:!!state.proxyAddress,address:state.proxyAddress||null,valid:true},config:state.config,hasKeys:true,keys:{apiKey:"demo…demo",secretSaved:true,savedAt:null},openOrders:2},error:null};
 if(name==="bot-control"&&action==="test-keys")return {data:{ok:true,message:"Demo preview — LBank is not contacted"},error:null};
 if(name==="bot-control"&&action==="order-check")return {data:{ok:true,sample:true,symbol:state.config.symbol,openOrders:2,botOrders:2,list:{ok:true,detail:"Sample: LBank is not contacted in the demo preview."},cancel:{ok:true,detail:"Sample: LBank is not contacted in the demo preview."}},error:null};
 if(name==="bot-control"&&action==="flow-stats")return {data:{sample:true,hours:options.body.hours||24,openOrders:2,summary:{checks_ok:3,checks_failed:1,starts:2,stops:1,runs:120,orders_accepted:214,orders_rejected:26,orders_cancelled:190,cancel_failed:2,orders_closed:22,reasons:[{reason:"Sample: insufficient balance",count:21},{reason:"Sample: price out of range",count:5}]},events:[{id:"s1",at:new Date(Date.now()-120000).toISOString(),kind:"rejected",ok:false,detail:"Sample: sell at 0.01002: insufficient balance"},{id:"s2",at:new Date(Date.now()-900000).toISOString(),kind:"start",ok:true,detail:""},{id:"s3",at:new Date(Date.now()-960000).toISOString(),kind:"check",ok:true,detail:"Sample: LBank accepted the key"},{id:"s4",at:new Date(Date.now()-3600000).toISOString(),kind:"stop",ok:true,detail:""}]},error:null};
 if(name==="bot-tick")return {data:{results:[{skipped:"Demo preview — no live orders placed"}]},error:null};
 if(name==="lbank-balance")return {data:options?.body?.health?{status:"ok"}:{ok:true,symbol:state.config.symbol,base:"GHD",quote:"USDT",price:0.01,bid:0.00998,ask:0.01002,qty:10,baseFree:10000,quoteFree:1000,canBuy:true,canSell:true,priceSource:"demo"},error:null};
 return {data:{success:true,is_running:state.config.is_running==="true",running:state.config.is_running==="true",balances:{USDT:1000,GHD:10000},status:"demo",symbol:state.config.symbol},error:null};
}}};
`;