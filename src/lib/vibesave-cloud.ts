import { VIBESAVE_PREVIEW_PROJECT_ID } from "./vibesave-preview";
import signInSource from "@/project-templates/vibesave/sign-in.tsx.txt?raw";

type File = { path: string; content: string };
export const VIBESAVE_CLOUD_PATH = "src/lib/pellux-cloud.ts";
const marker = "export const PELLUX_CLOUD_CONNECTED = true;";
export function vibeSaveSignInFile() {
  return { path: "src/components/SignInPage.tsx", content: signInSource };
}

/** The saved adapter, not a project ID alone, decides whether preview uses real Cloud. */
export function hasVibeSaveCloud(files: File[]) {
  return files.some((f) => f.path === VIBESAVE_CLOUD_PATH && f.content.includes(marker));
}

/** Explicit request adapter: no global fetch interception, local account data, or workspace credentials. */
export function buildVibeSaveCloudClient(projectId = VIBESAVE_PREVIEW_PROJECT_ID) {
  return `${marker}
const PROJECT = ${JSON.stringify(projectId)};
const configuredOrigin = import.meta.env.VITE_PELLUX_CLOUD_ORIGIN || "https://pelluxai.com";
// Protected workspace preview hosts cannot receive anonymous project-account requests.
const BASE = new URL(configuredOrigin).hostname.endsWith(".lovable.app") ? "https://pelluxai.com" : configuredOrigin;
const KEY = "vibesave_cloud_session_" + PROJECT;
function tabState(): Record<string,string>{try{const v=JSON.parse(window.name||"{}");return v&&typeof v==="object"&&!Array.isArray(v)?v:{};}catch{return {};}}
function storeToken(value: string|null){
 value?localStorage.setItem(KEY,value):localStorage.removeItem(KEY);
 if(window.origin==="null"){const state=tabState();if(value)state[KEY]=value;else delete state[KEY];window.name=JSON.stringify(state);}
}
function token(){return localStorage.getItem(KEY)||(window.origin==="null"?tabState()[KEY]:null);}
// Published opaque pages have no persistent browser storage; retain only this project's session in its own tab.
const restored=token();if(restored)localStorage.setItem(KEY,restored);
// Mobile networks and browser shields drop or block single requests; retry across both Cloud addresses, then explain the exact fix.
const HOSTS=[BASE,...["https://pelluxai.com","https://pelluxai.lovable.app"].filter((h)=>h!==BASE)];
let reachable=BASE;
export const CLOUD_ERRORS={
 offline:"Your device is offline. Turn on Wi-Fi or mobile data - VibeSave reconnects by itself as soon as you are back online.",
 timeout:"Pellux Cloud is taking too long to answer on this network. Move to a stronger signal or switch between Wi-Fi and mobile data - VibeSave keeps retrying.",
 blocked:"Something on this device is blocking pelluxai.com. Turn off your ad blocker, Brave Shields, VPN or Private DNS for this page (or allow pelluxai.com), then tap Retry now.",
};
async function send(path: string, baseHeaders: Record<string,string>, body: any, authenticated: boolean){
 let timedOut=false;
 for(let round=0;round<3;round++){
  if(round)await new Promise((r)=>setTimeout(r,round*1500));
  if(typeof navigator!=="undefined"&&navigator.onLine===false)break;
  for(const host of [reachable,...HOSTS.filter((h)=>h!==reachable)]){
   const headers={...baseHeaders};let payload=body;
   if(authenticated){const t=token();if(!t)throw new Error("Sign in first.");if(host==="https://pelluxai.com")headers["Authorization"]="Bearer "+t;else payload={...body,sessionToken:t};}
   const ctrl=typeof AbortController!=="undefined"?new AbortController():null;
   const timer=ctrl?setTimeout(()=>ctrl.abort(),12000):null;
   try{const response=await fetch(host+path,{method:"POST",headers,body:JSON.stringify(payload),...(ctrl?{signal:ctrl.signal}:{})});reachable=host;return response;}
   catch(error){if((error as any)?.name==="AbortError")timedOut=true;}
   finally{if(timer)clearTimeout(timer);}
  }
 }
 const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
 const error=new Error(offline?CLOUD_ERRORS.offline:timedOut?CLOUD_ERRORS.timeout:CLOUD_ERRORS.blocked);
 Object.assign(error,{code:offline?"offline":timedOut?"timeout":"blocked"});
 throw error;
}
async function request(path: string, body: any, authenticated = false){
 const headers: Record<string,string> = {"Content-Type":"text/plain;charset=UTF-8"};
 if(authenticated&&!token())throw new Error("Sign in first.");
 const response=await send(path,headers,body,authenticated);
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(response.status===401?"Your session has expired. Sign in again.":data.error||"Pellux Cloud is temporarily unavailable. Please try again.");Object.assign(error,{status:response.status});throw error;}
 return data;
}
const auth=(body: any)=>request("/api/public/project-auth",{...body,projectId:PROJECT});
const invoke=(name: string,body: any)=>request("/api/public/project-fn/"+PROJECT+"/"+name,body,true);
async function rows(table: string, op="select", values?: any, filters: any[]=[]): Promise<any[]>{
 const q: any={table,op,filters,limit:5000};if(values!==undefined)q["values"]=values;
 return (await invoke("app-data",{action:"query",query:q})).data||[];
}
async function profile(account: any){
 let saved=await rows("vibesave_profiles","select",undefined,[{op:"eq",col:"user_id",val:account.id}]);
 if(!saved.length)saved=await rows("vibesave_profiles","insert",{user_id:account.id,name:account.displayName||account.email?.split("@")[0]||"Member",email:account.email});
 const history=await rows("vibesave_downloads","select",undefined,[{op:"eq",col:"user_id",val:account.id}]);
 const rights=await invoke("app-admin",{action:"whoami"});
 const row=saved[0]||{};
 return {id:account.id,name:row.name||account.displayName,email:account.email,joinDate:row.created_at,downloads:history.length,isAdmin:rights.isAdmin===true};
}
async function account(){const t=token();if(!t)throw new Error("Sign in first.");const r=await auth({action:"session",token:t});if(!r.user){storeToken(null);throw new Error("Your session has expired. Sign in again.");}return r.user;}
function reply(data: any,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});}

export const APK_URL = BASE + "/api/public/project-apk/" + PROJECT;
export async function apkRequest(method: 'GET' | 'POST' | 'DELETE', file?: File) {
 const headers: Record<string,string> = {};
 if (method !== 'GET') { const value = token(); if (!value) throw new Error('Sign in first.'); headers['Authorization'] = 'Bearer ' + value; }
 const body = new FormData(); if (file) body.append('file', file);
 const response = await fetch(APK_URL + (method === 'GET' ? '?info' : ''), {method, headers, ...(method === 'POST' ? {body} : {})});
 const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not manage the APK. Please try again.'); return data;
}

export async function cloudFetch(input: string, options: RequestInit={}){
 const path=String(input).replace(/^https?:\\/\\/[^/]+/,"");
 const body=typeof options.body==="string"?JSON.parse(options.body):{};
 try{
  if(path==="/api/health"){
   try{await auth({action:"config"});}catch(error){const status=(error as any)?.status;if((error as any)?.code||(status && status!==429 && status<500))throw error;await auth({action:"config"});}
   return reply({status:"ok",cloud:true});
  }
  if(path==="/api/auth/register")return reply({error:"New accounts are not being accepted."},403);
  if(path==="/api/admin/visits"){const rights=await invoke("app-admin",{action:"whoami"});if(!rights.isAdmin)return reply({error:"Only the app owner can see visitors."},403);return reply(await invoke("app-admin",{action:"visits",days:body.days||30}));}
  if(path==="/api/auth/login"||path==="/api/auth/register"){
   let result=await auth({action:path.endsWith("register")?"signup":"signin",email:body.email,password:body.password,...(body.name?{displayName:body.name}:{})});
   if(result.verificationRequired){const code=window.prompt("Enter the verification code sent to "+result.email);if(!code)return reply({error:"Email verification is required. Sign in again to request a code."},400);result=await auth({action:"verify",email:result.email,code:code.trim()});}
   if(!result.token||!result.user)return reply({error:"Could not complete sign-in."},400);
   storeToken(result.token);
   return reply({token:result.token,user:await profile(result.user)});
  }
  if(path==="/api/auth/logout"){const t=token();if(t)await auth({action:"signout",token:t});storeToken(null);return reply({success:true});}
  if(!token()){if(path==="/api/tweets")return reply(await request("/api/public/project-fn/"+PROJECT+"/vibesave-video",{url:body.url}));if(path==="/api/downloads/increment")return reply({success:true,guest:true});if(path==="/api/downloads/history")return reply([]);}
const acct=await account();
  if(path==="/api/auth/profile")return reply(await profile(acct));
  if(path==="/api/downloads/history"){
   const data=await rows("vibesave_downloads","select",undefined,[{op:"eq",col:"user_id",val:acct.id}]);
   return reply(data.map(r=>({...r,userId:r.user_id,downloadedAt:r.created_at})));
  }
  if(path==="/api/downloads/increment"){
   if(typeof body.videoId!=="string"||!body.videoId)return reply({error:"Choose a video first."},400);
   await rows("vibesave_downloads","insert",{user_id:acct.id,videoId:body.videoId,videoTitle:String(body.title||"Untitled video").slice(0,300),url:typeof body.url==="string"?body.url:""});
   return reply({success:true});
  }
  if(path==="/api/users"||path==="/api/admin/stats"){
   const rights=await invoke("app-admin",{action:"whoami"});if(!rights.isAdmin)return reply({error:"Only the verified app owner can access this page."},403);
   const list=await invoke("app-admin",{action:"list-users"});
   const downloads=await rows("vibesave_downloads");
   const profiles=await rows("vibesave_profiles");
   const users=(list.users||[]).map((u: any)=>{const p=profiles.find(p=>p.email===u.email);return {id:p?.user_id||u.email,name:u.display_name||u.email,email:u.email,joinDate:u.created_at,downloads:downloads.filter(d=>d.user_id===p?.user_id).length};});
   return reply(path==="/api/users"?users:{totalUsers:users.length,totalDownloads:downloads.length,users,downloadHistory:downloads.map(r=>({...r,userId:r.user_id,downloadedAt:r.created_at,userName:users.find((u: any)=>u.id===r.user_id)?.name}))});
  }
  if(path==="/api/tweets")return reply(await invoke("vibesave-video",{url:body.url}));
    if(path==="/api/admin/set-password")return reply(await invoke("app-admin",{action:"set-password",email:body.email,password:body.password}));if(path==="/api/admin/socials")return reply(await invoke("app-admin",{action:"socials-get"}));if(path==="/api/admin/socials/save")return reply(await invoke("app-admin",{action:"socials-save",links:body.links}));if(path==="/api/admin/apps")return reply(await invoke("app-admin",{action:"apps-get"}));if(path==="/api/admin/apps/save")return reply(await invoke("app-admin",{action:"apps-save",apps:body.apps}));if(path==="/api/admin/tags")return reply(await invoke("app-admin",{action:"tags-get"}));if(path==="/api/admin/tags/save")return reply(await invoke("app-admin",{action:"tags-save",section:body.section,content:body.content}));if(path==="/api/admin/tags/file")return reply(await invoke("app-admin",{action:"tags-file",name:body.name,content:body.content}));
  return reply({error:"This action is not available."},404);
 }catch(error){return reply({error:error instanceof Error?error.message:"Pellux Cloud is unavailable. Please try again."},/Sign in|expired/.test(error instanceof Error?error.message:"")?401:400);}
}
`;
}

/** Changes only the imported app's account/data calls, preserving its page layout. */
export function connectVibeSaveFiles(files: File[]) {
  const app = files.find((f) => f.path === "src/App.tsx");
  const signup = files.find((f) => f.path === "src/components/SignupPage.tsx");
  if (!app || !signup) throw new Error("VibeSave's account pages are missing.");
  const key = `vibesave_cloud_session_${VIBESAVE_PREVIEW_PROJECT_ID}`;
  const connectedApp = "import { cloudFetch } from './lib/pellux-cloud';\n" + app.content
    .replace("const API_BASE = import.meta.env.DEV ? 'http://localhost:3001' : '';", "const API_BASE = '';")
    .replaceAll("fetch(`${API_BASE}", "cloudFetch(`${API_BASE}")
    .replaceAll("'authToken'", JSON.stringify(key))
    .replace("const [isAdmin] = useState(true); // Mock admin flag for demo", "const [isAdmin, setIsAdmin] = useState(false);")
    .replace("setUser(profile);", "setUser(profile);\n            setIsAdmin(profile.isAdmin === true);")
    .replaceAll("setUser(data.user || data);", "setUser(data.user || data);\n      setIsAdmin(data.user?.isAdmin === true);")
    .replace("setUser(null);", "setUser(null);\n    setIsAdmin(false);")
    .replace("title: tweet.title || tweet.text.substring(0, 50)", "title: tweet.title || tweet.text.substring(0, 50),\n            url: tweet.media[0]")
    .replaceAll("Cannot connect to server. Make sure backend is running (npm run dev).", "Cannot connect to Pellux Cloud. Please try again.")
    .replace("Real backend data via SQLite + JWT auth", "Pellux Cloud")
    .replace("No account or data stored", "Your saved data stays with your account");
  const connectedSignup = "import { cloudFetch } from '../lib/pellux-cloud';\n" + signup.content
    .replaceAll("fetch(`${API_BASE}", "cloudFetch(`${API_BASE}")
    .replace(/\{\/\* Header \*\/\}[\s\S]*?(?=<div className="bg-zinc-900)/, "")
    .replace(/\{\/\* Backend status banner \*\/\}[\s\S]*?(?=<form\s)/, "")
    .replace('Cannot connect to server. Please run "npm run dev" to start the backend.', 'Cannot connect to Pellux Cloud. Please try again.')
    .replace("Secure authentication with JWT + SQLite", "Secure sign-in with Pellux Cloud")
    .replace("console.error(err);", "");
  return [
    { path: VIBESAVE_CLOUD_PATH, content: buildVibeSaveCloudClient() },
    { path: app.path, content: connectedApp },
    { path: signup.path, content: connectedSignup },
  ];
}

/** Upgrade connected source without replacing the app's layout or its existing data. */
export function upgradeVibeSaveCloudFiles(files: File[]) {
  const app = files.find((file) => file.path === "src/App.tsx");
  if (!app || !hasVibeSaveCloud(files)) throw new Error("Connect VibeSave to Pellux Cloud first.");
  let content = app.content;
  if (!content.includes("const downloadActive = useRef(false);")) content = content
    .replace("useState, useEffect", "useState, useEffect, useRef")
    .replace("const [isProcessing, setIsProcessing] = useState(false);", "const [isProcessing, setIsProcessing] = useState(false);\n  const downloadActive = useRef(false);");
  if (!content.includes("const [safariSaveHelp, setSafariSaveHelp]")) content = content.replace("const [isProcessing, setIsProcessing] = useState(false);", "const [isProcessing, setIsProcessing] = useState(false);\n  const [safariSaveHelp, setSafariSaveHelp] = useState<'idle' | 'check' | 'steps'>('idle');");
  content = content.replace('{tweet.media[0]?.startsWith(\'https://video.twimg.com/\') && <p className="px-4 pb-3 text-center text-sm text-zinc-400">iPhone/iPad: confirm Download in Safari. If the video opens, use Share → Save to Files.</p>}', `{safariSaveHelp !== 'idle' && <section aria-label="Safari save help" className="mx-4 mb-4 rounded-2xl border border-zinc-700 bg-zinc-900 p-4 text-sm text-zinc-200">
                  {safariSaveHelp === 'check' ? <>
                    <h3 className="font-semibold text-white">Did the video open instead of downloading?</h3>
                    <p className="mt-2">Safari does not tell VibeSave whether the file saved. Choose what happened.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className="min-h-[48px] rounded-xl bg-white px-4 text-black" onClick={() => setSafariSaveHelp('steps')}>Video opened instead</button>
                      <button type="button" className="min-h-[48px] rounded-xl border border-zinc-600 px-4" onClick={() => setSafariSaveHelp('idle')}>It downloaded</button>
                    </div>
                  </> : <>
                    <h3 className="font-semibold text-white">Save the video to Files</h3>
                    <ol className="mt-3 list-decimal space-y-2 pl-5">
                      <li>Return to the video tab and tap Safari’s Share button (the square with an upward arrow).</li>
                      <li>Choose Save to Files. Scroll through the share-sheet actions if it is hidden.</li>
                      <li>Choose a folder, then tap Save.</li>
                    </ol>
                    <p className="mt-3">If you cannot find the video tab, tap Download file directly again, then follow these steps.</p>
                    <button type="button" className="mt-3 min-h-[48px] rounded-xl border border-zinc-600 px-4" onClick={() => setSafariSaveHelp('idle')}>Done</button>
                  </>}
                </section>}`);
  if (!content.includes("if (/iPhone|iPad|iPod/.test(navigator.userAgent)")) content = content.replace(
    'target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"',
    `onClick={() => {
                    if (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) setSafariSaveHelp('check');
                  }}
                  target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"`,
  );
  content = content
    .replace("setConnectionError('Backend responded with error');", "const failure = await res.json().catch(() => ({}));\n        setConnectionError(failure.error || 'Pellux Cloud is temporarily unavailable. Tap Retry Connection.');")
    .replace("if (!isBackendReady && connectionError) {", "if (!user && !isBackendReady && connectionError) {")
    .replace(/Run <span[^>]*>npm run dev<\/span> in your terminal/, "Your account and saved data remain in Pellux Cloud.");
  const start = content.indexOf("  const downloadVideo = async () => {");
  const end = content.indexOf("  const copyLink = async () => {", start);
  if (start < 0 || end < start) throw new Error("VibeSave's download handler could not be located.");
  content = content.slice(0, start) + `  const downloadVideo = async () => {
    const mediaUrl = tweet?.media[0];
    if (!tweet || !mediaUrl || downloadActive.current) return;
    downloadActive.current = true;
    setIsProcessing(true);
    setError('');
    setSuccessMessage('');
    setSafariSaveHelp('idle');
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const directSave = appleMobile && new URL(mediaUrl).hostname === 'video.twimg.com';
    try {
      if (directSave) {
        setSafariSaveHelp('check');
        // Hand Safari the attachment during the tap, before any await loses user activation.
        const link = document.createElement('a');
        link.href = 'https://pelluxai.com/api/public/vibesave-file?url=' + encodeURIComponent(mediaUrl) + '&id=' + encodeURIComponent(tweet.id);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.referrerPolicy = 'no-referrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
      let response: Response;
      try { response = await fetch(mediaUrl, { referrerPolicy: 'no-referrer' }); }
      catch { response = new Response(null, { status: 503 }); }
      if (!response.ok && new URL(mediaUrl).hostname === 'video.twimg.com') {
        response = await fetch('https://pelluxai.com/api/public/vibesave-file?url=' + encodeURIComponent(mediaUrl) + '&id=' + encodeURIComponent(tweet.id), { referrerPolicy: 'no-referrer' });
      }
      if (!response.ok) throw new Error('The video file is unavailable. Look up the post again.');
      const blob = await response.blob();
      if (!blob.size) throw new Error('The video file is empty. Look up the post again.');
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = 'vibesave-' + tweet.id + '.mp4';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { link.remove(); window.URL.revokeObjectURL(objectUrl); }, 30000);
      }
      const saved = await cloudFetch('/api/downloads/increment', {
        method: 'POST', body: JSON.stringify({ videoId: tweet.id, title: tweet.title || tweet.text.slice(0, 50), url: mediaUrl })
      });
      if (!saved.ok) {
        const failure = await saved.json().catch(() => ({}));
        setError('Download started, but history was not saved. ' + (failure.error || 'Try again later.'));
      } else {
        const currentToken = token || localStorage.getItem("vibesave_cloud_session_4cbbd551-5c10-459f-816c-90bfaa1ef40a");
        if (backendUser?.id && currentToken) await fetchBackendUser(backendUser.id, currentToken);
        if (currentToken) await fetchDownloadHistory(currentToken);
        setSuccessMessage(directSave ? 'Download requested. Confirm Download in Safari; if the video opens, use Share → Save to Files. Request saved to your history.' : 'Download started and saved to your history.');
      }
    } catch (err: any) {
      setError(err instanceof TypeError ? 'The video file could not be reached. Look up the post again, then retry the download.' : err.message || 'The video could not be downloaded. Please try again.');
    } finally {
      downloadActive.current = false;
      setIsProcessing(false);
    }
  };

` + content.slice(end);
  const pollStart = content.indexOf("  // Poll health every 8s with exponential backoff on failure");
  const pollEnd = content.indexOf("  // Refresh admin data", pollStart);
  if (pollStart >= 0 && pollEnd > pollStart) content = content.slice(0, pollStart) + `  // Serial health checks: transient Cloud failures must not interrupt an open account.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let delay = 8000;
    const poll = async () => {
      const healthy = await checkBackendHealth();
      delay = healthy ? 8000 : Math.min(30000, delay * 1.5);
      if (!cancelled) timer = setTimeout(poll, delay);
    };
    timer = setTimeout(poll, delay);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

` + content.slice(pollEnd);
  return [{ path: VIBESAVE_CLOUD_PATH, content: buildVibeSaveCloudClient() }, { path: app.path, content }];
}