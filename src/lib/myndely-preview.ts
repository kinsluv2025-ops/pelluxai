/** Explicit editor-only adapter. Never used by public project compilation. */
export const MYNDELY_PREVIEW_PROJECT_ID = "8461fec8-ebf0-4fd4-9e79-8c2e5d4b9cac";

export const MYNDELY_PREVIEW_CLIENT = `
import photo1 from "@/assets/s1.jpg";
import photo2 from "@/assets/s2.jpg";
import photo3 from "@/assets/s3.jpg";
const KEY="myndely-preview-v1";
const ME="11111111-1111-4111-8111-111111111111";
const A="22222222-2222-4222-8222-222222222222";
const B="33333333-3333-4333-8333-333333333333";
const now=()=>new Date().toISOString();
const profile=(id,name,username,avatar_url,public_no)=>({id,display_name:name,username,avatar_url,public_no,bio:"Welcome to my Myndely preview profile.",country:"IT",language:"en",created_at:now()});
const defaults=()=>({signedOut:false,coins:1200,diamonds:240,tables:{
 profiles:[profile(ME,"Preview member","preview_member",photo3,100001),profile(A,"Luna","luna",photo1,100002),profile(B,"Kai","kai",photo2,100003)],
 follows:[{follower_id:ME,followee_id:A},{follower_id:B,followee_id:ME}],
 direct_messages:[{id:"welcome-dm",sender_id:A,recipient_id:ME,body:"Hi! Welcome to Myndely. How is your day going?",created_at:now(),read_at:null}],
 team_senders:[{id:"welcome-team",name:"Myndely Team",emoji:"💜"}],
 team_messages:[{id:"welcome-team-message",user_id:ME,sender_id:"welcome-team",from_user:false,body:"Welcome! Enjoy exploring Myndely.",created_at:now()}],
 live_rooms:[{id:"u-luna-preview",owner_id:A,title:"🎵 Music · Evening session",access:"public",price:0},{id:"u-kai-preview",owner_id:B,title:"💬 Pop · Coffee and conversation",access:"public",price:0}],
 vip_memberships:[],gift_unlocks:[],verification_requests:[],gallery_items:[],reports:[]},uploads:{}});
function read(){try{return JSON.parse(localStorage.getItem(KEY)||"null")||defaults()}catch{return defaults()}}
function write(s){localStorage.setItem(KEY,JSON.stringify(s))}
const result=(data,error=null)=>({data,error});
const unavailable=()=>result(null,{message:"This action needs Myndely's own server. No real request was sent."});
const SAMPLE_EMAIL="member@example.invalid";
function me(){return read().userId||ME}
function accountsOf(s){return s.accounts||(s.accounts=[{id:ME,email:SAMPLE_EMAIL,sample:true,meta:{display_name:"Preview member"}}])}
async function hashPw(email,pw){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("myndely-preview:"+email+":"+pw));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
const authError=m=>({message:m,name:"AuthApiError"});
function currentUser(){const s=read();if(s.signedOut)return null;const id=s.userId||ME;const a=accountsOf(s).find(x=>x.id===id);return {id,email:a?.email||SAMPLE_EMAIL,user_metadata:a?.meta||{},created_at:a?.created_at||now()}}
function currentSession(){const user=currentUser();return user?{user,access_token:"preview-only-not-a-real-token"}:null}
const listeners=new Set();
function announce(event){listeners.forEach(cb=>cb(event,currentSession()))}
function from(table){
 let filters=[],operation="read",values=[],single=false,limit=Infinity,sort=null;
 const q={
 select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},neq(k,v){filters.push(r=>r[k]!==v);return q},
 in(k,v){filters.push(r=>v.includes(r[k]));return q},is(k,v){filters.push(r=>(r[k]??null)===v);return q},
 gt(k,v){filters.push(r=>r[k]>v);return q},gte(k,v){filters.push(r=>r[k]>=v);return q},lt(k,v){filters.push(r=>r[k]<v);return q},
 or(expr){const ids=[...expr.matchAll(/(?:sender_id|recipient_id)\.eq\.([0-9a-f-]{36})/g)].map(m=>m[1]);if(ids.length)filters.push(r=>ids.includes(r.sender_id)&&ids.includes(r.recipient_id));return q},
 order(k,opts){sort=[k,opts?.ascending!==false];return q},limit(n){limit=n;return q},range(a,b){limit=b-a+1;return q},
 single(){single=true;return q},maybeSingle(){single=true;return q},
 insert(v){operation="insert";values=Array.isArray(v)?v:[v];return q},upsert(v){operation="upsert";values=Array.isArray(v)?v:[v];return q},
 update(v){operation="update";values=[v];return q},delete(){operation="delete";return q},
 then(resolve,reject){return Promise.resolve().then(()=>{
  const s=read();const rows=s.tables[table]||[];const matches=r=>filters.every(f=>f(r));let data;
  if(operation!=="read"){
   if(!s.tables[table])s.tables[table]=rows;
   if(operation==="delete"){data=rows.filter(matches);s.tables[table]=rows.filter(r=>!matches(r));}
   else if(operation==="update"){data=rows.filter(matches);data.forEach(r=>Object.assign(r,values[0]));s.tables[table]=rows;}
   else {data=values.map(v=>{const existing=operation==="upsert"?rows.find(r=>r.id===v.id):null;if(existing){Object.assign(existing,v);return existing}const row={id:crypto.randomUUID(),created_at:now(),read_at:null,...v};rows.push(row);return row});s.tables[table]=rows;}
   write(s);
  }else data=rows.filter(matches);
  if(sort)data=[...data].sort((a,b)=>String(a[sort[0]]??"").localeCompare(String(b[sort[0]]??""))*(sort[1]?1:-1));
  data=data.slice(0,limit);return {...result(single?(data[0]??null):data),count:data.length};
 }).then(resolve,reject)}
 };return q;
}
function rooms(){const s=read();return s.tables.live_rooms.map(r=>{const p=s.tables.profiles.find(p=>p.id===r.owner_id);return {room:r.id,viewers:r.owner_id===A?128:64,title:r.title,host:p?.display_name||"Creator",avatar_url:p?.avatar_url,country:p?.country,access:r.access,price:r.price}})}
async function rpc(name,args={}){
 const s=read(),p=s.tables.profiles,uid=args._uid||me();
 const publicProfile=id=>p.find(x=>x.id===id);
 if(name==="my_wallet")return result({coins:s.coins,diamonds:s.diamonds});
 if(name==="coin_stats")return result([{sent:35,received:240}]);
 if(name==="public_user_stats")return result([{sent:35,received:240,followers:1,following:1}]);
 if(name==="public_profile")return result(p.filter(x=>x.id===args._uid));
 if(name==="list_public_profiles")return result(p.filter(x=>x.id!==me()&&JSON.stringify([x.display_name,x.username,x.public_no]).toLowerCase().includes((args._q||"").toLowerCase())).slice(0,args._limit||100));
 if(name==="follow_counts")return result([{following:s.tables.follows.filter(r=>r.follower_id===uid).length,followers:s.tables.follows.filter(r=>r.followee_id===uid).length}]);
 if(name==="follow_list")return result(s.tables.follows.filter(r=>args._kind==="following"?r.follower_id===uid:r.followee_id===uid).map(r=>({...publicProfile(args._kind==="following"?r.followee_id:r.follower_id),i_follow:s.tables.follows.some(f=>f.follower_id===me()&&f.followee_id===(args._kind==="following"?r.followee_id:r.follower_id))})));
 if(name==="dm_threads"){
  const all=s.tables.direct_messages.filter(m=>m.sender_id===me()||m.recipient_id===me()),ids=[...new Set(all.map(m=>m.sender_id===me()?m.recipient_id:m.sender_id))];
  return result(ids.map(id=>{const messages=all.filter(m=>m.sender_id===id||m.recipient_id===id),last=messages.at(-1),person=publicProfile(id);return {partner_id:id,name:person?.display_name||"Member",avatar_url:person?.avatar_url,last_body:last.body,last_at:last.created_at,last_mine:last.sender_id===me(),unread:messages.filter(m=>m.recipient_id===me()&&!m.read_at).length}}));
 }
 if(name==="user_live_rooms")return result(s.tables.live_rooms.filter(r=>(args._uids||[]).includes(r.owner_id)).map(r=>({owner_id:r.owner_id,room:r.id})));
 if(name==="live_now_cards")return result(rooms());
 if(name==="room_access")return result([{status:"ok",access:"public",price:0}]);
 if(name==="room_host"){const room=s.tables.live_rooms.find(r=>r.id===args._room);const host=publicProfile(room?.owner_id);return result(room&&host?[{owner_id:host.id,name:host.display_name,username:host.username,avatar_url:host.avatar_url,title:room.title}]:[])}
 if(name==="has_role")return result(true);
 if(["my_referrals","pk_live","gallery_list","pk_for_room"].includes(name))return result([]);
 if(name==="my_payout_cycle_used")return result(0);
 if(name==="lucky_config")return result([]);
 if(/withdraw|payout/.test(name))return unavailable();
 if(/gift|send|buy|spend/.test(name)){const cost=Number(args._amount||args._coins||args._price||0)||0;if(cost>s.coins)return result(null,{message:"Not enough coins (preview)."});s.coins-=cost;s.diamonds+=Math.floor(cost/5);write(s);return result({ok:true,coins:s.coins})}
 return result([]);
}
const channel=(name)=>{const callbacks=[];let presence={};const c={on(type,filter,cb){callbacks.push({type,filter,cb});return c},subscribe(cb){queueMicrotask(()=>cb?.("SUBSCRIBED"));return c},presenceState(){return presence},async track(v){presence={preview:[v]};callbacks.filter(x=>x.type==="presence").forEach(x=>x.cb());return "ok"},async untrack(){presence={};return "ok"},async send(v){callbacks.filter(x=>x.type==="broadcast"&&x.filter.event===v.event).forEach(x=>x.cb({payload:v.payload}));return "ok"},async unsubscribe(){return "ok"}};return c};
const storage={from(bucket){return {async upload(path,file){if(!file.type.startsWith("image/")||file.size>2*1024*1024)return result(null,{message:"Choose an image smaller than 2 MB for preview."});const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});const s=read();s.uploads[bucket+"/"+path]=url;write(s);return result({path})},async createSignedUrl(path){return result({signedUrl:read().uploads[bucket+"/"+path]||""})},getPublicUrl(path){return {data:{publicUrl:read().uploads[bucket+"/"+path]||""}}},async remove(paths){const s=read();paths.forEach(p=>delete s.uploads[bucket+"/"+p]);write(s);return result([])}}}};
export const supabase={from,rpc,storage,channel,removeChannel:async c=>c.unsubscribe(),removeAllChannels:async()=>{},auth:{
 getUser:async()=>result({user:currentUser()}),getSession:async()=>result({session:currentSession()}),refreshSession:async()=>result({session:currentSession()}),
 onAuthStateChange(cb){listeners.add(cb);queueMicrotask(()=>cb("INITIAL_SESSION",currentSession()));return {data:{subscription:{unsubscribe(){listeners.delete(cb)}}}}},
 async signOut(){const s=read();s.signedOut=true;write(s);announce("SIGNED_OUT");return {error:null}},
 async signInWithPassword({email,password}={}){const s=read(),e=String(email||"").trim().toLowerCase(),a=accountsOf(s).find(x=>x.email===e);
  if(!a||(!a.sample&&a.pw!==await hashPw(e,password||"")))return result({user:null,session:null},authError("Invalid login credentials"));
  s.signedOut=false;s.userId=a.id;write(s);announce("SIGNED_IN");return result({user:currentUser(),session:currentSession()})},
 async signUp({email,password,options}={}){const s=read(),e=String(email||"").trim().toLowerCase();
  const at=e.indexOf("@");if(at<1||e.lastIndexOf(".")<at+2||e.endsWith(".")||e.includes(" "))return result({user:null,session:null},authError("Enter a valid email address."));
  if(String(password||"").length<6)return result({user:null,session:null},authError("Password should be at least 6 characters."));
  if(accountsOf(s).some(x=>x.email===e))return result({user:null,session:null},authError("User already registered"));
  const id=crypto.randomUUID(),meta=options?.data||{},name=e.split("@")[0];
  s.accounts.push({id,email:e,pw:await hashPw(e,password),meta,created_at:now()});
  s.tables.profiles.push({...profile(id,name,name.replace(/[^a-z0-9_]/g,"_").slice(0,20),null,100000+s.tables.profiles.length+1),country:meta.country||"IT",bio:""});
  s.signedOut=false;s.userId=id;write(s);announce("SIGNED_IN");return result({user:currentUser(),session:currentSession()})},
 async signInWithOAuth(){return unavailable()},
 async resetPasswordForEmail(){return result(null,{message:"Password reset emails need Myndely's own server. In this preview, sign in and change your password instead."})},
 async updateUser(attrs={}){const s=read(),u=currentUser();if(!u)return result({user:null},authError("Sign in first."));const a=accountsOf(s).find(x=>x.id===u.id);
  if(attrs.password){if(String(attrs.password).length<6)return result({user:null},authError("Password should be at least 6 characters."));if(a){a.sample=false;a.pw=await hashPw(a.email,attrs.password)}}
  if(attrs.data&&a)a.meta={...a.meta,...attrs.data};write(s);announce("USER_UPDATED");return result({user:currentUser()})}
},functions:{invoke:async(name)=>result({ok:true,preview:true,message:"Simulated in preview: "+name})}};
export const previewRooms=rooms;
`;

export function myndelyPreviewModules(): Record<string, string> {
  return {
    "src/integrations/supabase/client.ts": MYNDELY_PREVIEW_CLIENT,
    "src/lib/livekit.functions.ts": `
import {previewRooms} from "@/integrations/supabase/client";
const HOST=${JSON.stringify(typeof window!=="undefined"?window.location.origin:"")};
const tok=async(a)=>{const d=a?.data??a??{};let r={};try{r=JSON.parse(localStorage.getItem("myndely-preview-admin")||"{}")}catch{}
 const key=r.lkKey||"";if(!key)throw new Error("Add your Pellux AI key in Admin → Live video server, then tap Save.");
 let path="/api/public/v1/livekit/token";try{if(r.lkUrl)path=new URL(r.lkUrl).pathname}catch{}
 const room=String(d.room||"preview").replace(/[^A-Za-z0-9_-]/g,"-").slice(0,64)||"preview";
 const res=await fetch(HOST+path,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},body:JSON.stringify({room,name:d.name,publish:!!d.publish,ttl_seconds:3600})});
 const j=await res.json().catch(()=>({}));if(!res.ok||!j.token)throw new Error("Pellux AI said: "+(j.error||("error "+res.status)));return {token:j.token,url:j.url}};
export const listLiveRooms=async()=>previewRooms();
export const getLiveKitToken=tok;
export const getCallToken=tok;
export const getSeatToken=tok;
export const setRoomInfo=async()=>({ok:true});
`,
    "src/lib/country.functions.ts": `export const getMyCountry=async()=>({country:"IT"});`,
    "src/lib/giftSongs.functions.ts": `export const getGiftSongs=async()=>({songs:{}});export const saveGiftSongs=async()=>({ok:true});`,
    "src/lib/gallery.functions.ts": `import {supabase} from "@/integrations/supabase/client";export const listGallery=async({data})=>{const {data:items}=await supabase.from("gallery_items").select("*").eq("user_id",data.owner);return Promise.all(items.map(async i=>({...i,url:(await supabase.storage.from("gallery").createSignedUrl(i.path)).data.signedUrl,unlocked:true,unlocks:0})))}`,
    "src/lib/admin.functions.ts": `
const HOST=${JSON.stringify(typeof window!=="undefined"?window.location.origin:"")};
const K="myndely-preview-admin";
const rd=()=>{try{return JSON.parse(localStorage.getItem(K)||"{}")}catch{return {}}};
const wr=(patch)=>{localStorage.setItem(K,JSON.stringify({...rd(),...patch}));return {ok:true}};
const arg=(a)=>a?.data??a??{};
const has=(v)=>!!(v&&String(v).length);
export const amIAdmin=async()=>({admin:true});
export const getPayoutConfig=async()=>({rate:250,min:2000,methods:["PayPal","Bank transfer (IBAN)","USDT (TRC20)"],schedule:"weekly",day:1,cap:0,...(rd().payout||{})});
export const getStore=async()=>rd().store||{packs:[],methods:[],publishableKey:""};
export const saveStore=async(a)=>wr({store:arg(a)});
export const getStripeButton=async()=>({buttonId:rd().stripeButton||"",publishableKey:rd().stripePk||""});
export const saveStripeButton=async(a)=>{const d=arg(a);return wr({stripeButton:d.buttonId||"",stripePk:d.publishableKey||""})};
export const getTikTokPixel=async()=>({pixelId:rd().pixel||""});
export const saveTikTokPixel=async(a)=>wr({pixel:arg(a).pixelId||""});
export const getLiveKitSettings=async()=>{const r=rd();return {url:r.lkUrl||"",hasKey:has(r.lkKey),hasSecret:has(r.lkSecret)}};
export const saveLiveKitSettings=async(a)=>{const d=arg(a),r=rd();return wr({lkUrl:d.url??r.lkUrl,lkKey:d.apiKey||r.lkKey,lkSecret:d.apiSecret||r.lkSecret})};
export const getPelluxSettings=async()=>{const r=rd();return {hasKey:has(r.pxKey),baseUrl:r.pxUrl||"",model:r.pxModel||""}};
export const savePelluxSettings=async(a)=>{const d=arg(a),r=rd();return wr({pxKey:d.clearKey?"":(d.apiKey||r.pxKey),pxUrl:d.baseUrl||"",pxModel:d.model||""})};
export const testPelluxConnection=async()=>({ok:true,message:"Preview: settings look good (no real request sent)."});
export const testPelluxVideo=async()=>{const r=rd();const url=r.lkUrl||"",key=r.lkKey||"";if(!url||!key)return {ok:false,message:"Add the video server address and key, then tap Save first."};if(!/\\/livekit\\/token/.test(url))return {ok:true,message:"Saved. Your own LiveKit server will be used when Myndely is published."};const tryUrls=[];try{const u=new URL(url);if(/pelluxai\\.com$/.test(u.hostname)&&HOST)tryUrls.push(HOST+u.pathname)}catch{}tryUrls.push(url);let lastErr;for(const t of tryUrls){try{const res=await fetch(t,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},body:JSON.stringify({room:"myndely-test",publish:false,ttl_seconds:60})});const j=await res.json().catch(()=>({}));if(res.ok&&j.token)return {ok:true,message:"Working: Pellux AI video server answered and created a test room pass."};return {ok:false,message:"Pellux AI said: "+(j.error||j.message||("error "+res.status))}}catch(e){lastErr=e}}return {ok:false,message:"Could not reach the video server. Check your internet and try again."}};
export const getPayoutKeyStatus=async()=>({hasKey:has(rd().payoutKey)});
export const savePayoutSettings=async(a)=>wr({payout:arg(a)});
export const getCryptoPayoutStatus=async()=>({hasKey:has(rd().cryptoKey)});
export const saveCryptoPayout=async(a)=>wr({cryptoKey:arg(a).apiKey||"set"});
export const getStripeWebhookStatus=async()=>({hasSecret:has(rd().whSecret)});
export const saveStripeWebhookSecret=async(a)=>wr({whSecret:arg(a).secret||"set"});
export const saveLuckySettings=async(a)=>wr({lucky:arg(a)});
export const listWithdrawals=async()=>[];
export const listAdminUsers=async()=>[];
${["autoPayWithdrawal","adjustUserBalance","setUserCountry","setUserBlocked","deleteUserAccount","autoPayUsdt"].map(name => `export const ${name}=async()=>({ok:true});`).join("\n")}
`,
    "src/lib/scout.functions.ts": `export const scoutStreams=async()=>({picks:[],summary:"Preview: Luna and Kai are live now."});`,
    "src/lib/cohost.functions.ts": `export const askCoHost=async()=>({reply:"Preview co-host: welcome everyone, say hi in chat!"});`,
  };
}