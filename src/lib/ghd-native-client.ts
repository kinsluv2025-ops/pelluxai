/** Self-contained compatibility client saved only into ghdtrading's frontend. */
export function buildGhdNativeClient(projectId: string) {
  return `
const PROJECT=${JSON.stringify(projectId)};
const BASE="https://pelluxai.app";
let ready;
let cachedUser=null;
function stableUser(user){if(user&&cachedUser&&JSON.stringify(user)===JSON.stringify(cachedUser))return cachedUser;cachedUser=user;return user;}
function sdk(){
 if(!ready)ready=new Promise((resolve,reject)=>{
  if(window.PelluxAuth)return resolve(window.PelluxAuth);
  const script=document.createElement("script");script.src=BASE+"/pellux-auth.js";script.dataset.project=PROJECT;
  script.onload=()=>resolve(window.PelluxAuth);script.onerror=()=>{ready=null;reject(new Error("Could not load Pellux sign-in. Please retry."))};document.head.appendChild(script);
 });return ready;
}
async function invoke(name,options={}){
 try{
  const api=await sdk();await api.ready;
  if(typeof api.invoke!=="function")throw new Error("Pellux connection update is not live yet. Please publish Pellux and reload.");
  const body={...(options.body||{})};
  if(name==="bot-tick"&&body.probe){body.dryRun=true;delete body.probe;}
  const data=await api.invoke(name,body);
  if(data.error)throw new Error(data.error==="missing_api_keys"?"Save your LBank API key and secret in Settings first.":data.error);
  if(name==="bot-tick"&&!body.health){
   const failed=data.results?.find(r=>r.skipped||r.ok===false);
   if(failed)throw new Error(failed.skipped||"LBank rejected the order");
  }
  return {data,error:null};
 }catch(error){return {data:null,error};}
}
function from(table){
 let writes=null,patch=null,count=100,single=null;const filters=[];const eqs={};
 const q={select(){return q},eq(k,v){eqs[k]=v;filters.push(r=>r[k]===v);return q},neq(){return q},gt(){return q},gte(){return q},lt(){return q},lte(){return q},in(k,v){filters.push(r=>v.includes(r[k]));return q},order(){return q},limit(n){count=n;return q},
 upsert(rows){writes=Array.isArray(rows)?rows:[rows];return q},insert(rows){writes=Array.isArray(rows)?rows:[rows];return q},update(values){patch=values||{};return q},delete(){patch={};return q},
 maybeSingle(){single="maybe";return q},single(){single="one";return q},
 async then(resolve,reject){try{
  const finish=(data)=>{if(!single)return resolve({data,error:null});const row=Array.isArray(data)?data[0]??null:data??null;if(single==="one"&&!row)return resolve({data:null,error:new Error("No row found")});return resolve({data:row,error:null});};
  if(table!=="bot_config"&&table!=="bot_stats"){if(writes||patch)return resolve({data:null,error:null});return finish([]);}
  if(writes||patch){
   if(table!=="bot_config")throw new Error("Trading history is read-only.");
   let config;
   if(writes)config=Object.fromEntries(writes.filter(r=>r.config_key).map(r=>[r.config_key,r.config_value]));
   else{const key=eqs.config_key??eqs.id;if(!key||patch.config_value===undefined)return resolve({data:null,error:null});config={[key]:patch.config_value};}
   if(config.spread!==undefined)config.spread_pct=String(Number(config.spread)*100);
   const result=await invoke("bot-control",{body:{action:"set-config",config}});
   return resolve({data:null,error:result.error});
  }
  const result=await invoke("bot-control",{body:{action:table==="bot_config"?"get-config":"get-stats"}});
  if(result.error)return resolve(result);
  if(table==="bot_config")result.data.config.bot_status=result.data.config.is_running==="true"?"running":"stopped";
  const account=cachedUser;
  let data=table==="bot_config"?Object.entries(result.data.config).map(([config_key,config_value])=>({id:config_key,user_id:account?.id,config_key,config_value})):result.data.stats||[];
  return finish(data.filter(r=>filters.every(f=>f(r))).slice(0,count));
 }catch(error){return resolve({data:null,error});}}};return q;
}
async function authenticate(method,values){try{
 const api=await sdk();let user=await api[method](values.email,values.password);
 if(user?.verificationRequired){const code=window.prompt("Enter the 6-digit verification code sent to "+user.email);if(!code)throw new Error("Email verification required. Sign in again when you have your code.");user=await api.verifyEmail(user.email,code);}
 return {data:{user,session:user?{user}:null},error:null};
}catch(error){return {data:null,error};}}
const channel={on(){return channel},subscribe(){return channel}};
export const supabase={from,functions:{invoke},channel:()=>channel,removeChannel(){},
 rpc:async(fn,args={})=>{const r=await invoke("bot-control",{body:{action:"volume-hourly",hours:args.p_hours??args.hours??24,filled:args._filled===true}});if(r.error)return {data:[],error:r.error};const rows=r.data.rows||[];if(fn==="get_hourly_volume"||fn==="get_volume_hourly"){const m={};for(const x of rows){const k=x.hour;m[k]=m[k]||{hour:k,volume:0,trade_count:0};m[k].volume+=x.qty;m[k].trade_count+=x.trade_count;}return {data:Object.values(m),error:null};}return {data:rows,error:null};},
 auth:{
  getSession:async()=>{const user=stableUser(await (await sdk()).getUser());return {data:{session:user?{user}:null},error:null}},
  getUser:async()=>({data:{user:stableUser(await (await sdk()).getUser())},error:null}),
  onAuthStateChange(cb){let off,active=true;sdk().then(async api=>{await api.ready;if(!active)return;off=api.onChange(value=>{const user=stableUser(value);cb(user?"SIGNED_IN":"SIGNED_OUT",user?{user}:null)});const user=stableUser(await api.getUser());if(active)cb("INITIAL_SESSION",user?{user}:null)}).catch(()=>{if(active)cb("SIGNED_OUT",null)});return {data:{subscription:{unsubscribe(){active=false;off?.()}}}}},
  signInWithPassword:values=>authenticate("signIn",values),signUp:values=>authenticate("signUp",values),
  signOut:async()=>{await (await sdk()).signOut();return {error:null}},
  resetPasswordForEmail:async email=>{try{const api=await sdk();await api.requestPasswordReset(email);if(typeof api.resetPassword!=="function")return {error:null};const code=window.prompt("Enter the 6-digit reset code sent to "+email);if(!code)return {error:new Error("Password not changed. Request a new code when you are ready.")};const password=window.prompt("Enter your new password (at least 8 characters)");if(!password)return {error:new Error("Password not changed.")};await api.resetPassword(email,code,password);return {error:null}}catch(error){return {error}}},
  updateUser:async()=>({error:new Error("Use the emailed Pellux reset code to reset your password.")})
 }};
`;
}