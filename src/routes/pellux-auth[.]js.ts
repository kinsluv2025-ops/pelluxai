import { createFileRoute } from "@tanstack/react-router";
import { PROJECT_PAGE_BASE } from "@/lib/site";

// Drop-in SDK for apps built in Pellux projects:
// <script src="https://pelluxai.app/pellux-auth.js" data-project="PROJECT_ID"></script>
// Calls go straight to the primary address: pelluxai.com only redirects there, and browsers refuse redirected cross-site calls.
const sdk = (base: string, rt: { url: string; key: string }) => `(function(){
var RT=${JSON.stringify(rt)};
var s=document.currentScript;var P=(s&&s.dataset.project)||window.PELLUX_PROJECT_ID;var B=${JSON.stringify(base)};
var C={email:true,phone:true,google:true,apple:true,googleCustom:false,appleCustom:false};var K="pellux_auth_"+P;var L=[];var user=null;
function wn(){try{return JSON.parse(window.name||"{}")}catch(e){return {}}}
function store(t){try{t?localStorage.setItem(K,t):localStorage.removeItem(K)}catch(e){}var o=wn();if(t)o[K]=t;else delete o[K];try{window.name=JSON.stringify(o)}catch(e){}}
function tok(){var t=null;try{t=localStorage.getItem(K)}catch(e){}return t||wn()[K]||null}
function emit(){L.forEach(function(f){try{f(user)}catch(e){}})}
function call(b){b.projectId=P;return fetch(B+"/api/public/project-auth",{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Request failed");return j})})}
function ok(r){if(r&&r.verificationRequired)return r.phone?{verificationRequired:true,phone:r.phone}:{verificationRequired:true,email:r.email};store(r.token);user=r.user;emit();return r.user}
function id(x){return /^\\+/.test(x)?{phone:x.replace(/[\\s-]/g,"")}:{email:x}}
function nonce(){var a=new Uint8Array(24);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(b){return("0"+b.toString(16)).slice(-2)}).join("")}
function social(p){return new Promise(function(res,rej){var n=nonce(),fin=false,t0=Date.now();var u=(p==="google"&&C&&C.googleCustom)?B+"/api/public/project-auth/google/start?project="+P+"&nonce="+n:(p==="apple"&&C&&C.appleCustom)?B+"/api/public/project-auth/apple/start?project="+P+"&nonce="+n:B+"/project-auth/connect?project="+P+"&provider="+p+"&nonce="+n;var w=window.open(u,"pellux_auth","width=480,height=680");if(!w)return rej(new Error("Allow pop-ups to sign in"));
function done(r){if(fin)return;fin=true;clearInterval(iv);window.removeEventListener("message",h);res(ok(r))}
function h(e){if(e.origin!==B||!e.data||e.data.type!=="pellux-auth"||e.data.project!==P||!e.data.token)return;done(e.data)}window.addEventListener("message",h);
var iv=setInterval(function(){if(fin)return;if(Date.now()-t0>600000){fin=true;clearInterval(iv);window.removeEventListener("message",h);return rej(new Error("Sign-in timed out"))}call({action:"claim",nonce:n}).then(function(r){if(r&&r.token)done(r)}).catch(function(){})},2000)})}
window.PelluxAuth={
signUp:function(login,password,name){var b=id(login);b.action="signup";b.password=password;if(name)b.displayName=name;return call(b).then(ok)},
signIn:function(login,password){var b=id(login);b.action="signin";b.password=password;return call(b).then(ok)},
signInWithGoogle:function(){return social("google")},
signInWithApple:function(){return social("apple")},
signOut:function(){var t=tok();store(null);user=null;emit();return t?call({action:"signout",token:t}).catch(function(){}):Promise.resolve()},
verifyEmail:function(email,code){return call({action:"verify",email:email,code:String(code).trim()}).then(ok)},
resendCode:function(email){return call({action:"resend",email:email})},
verifyPhone:function(phone,code){return call({action:"verify-phone",phone:String(phone).replace(/[\\s-]/g,""),code:String(code).trim()}).then(ok)},
resendPhoneCode:function(phone){return call({action:"resend-phone",phone:String(phone).replace(/[\\s-]/g,"")})},
requestPasswordReset:function(email){return call({action:"forgot",email:email})},
resetPassword:function(email,code,password){return call({action:"reset",email:email,code:String(code).trim(),password:password}).then(ok)},
getUser:function(){var t=tok();if(!t)return Promise.resolve(null);return call({action:"session",token:t}).then(function(r){user=r.user;if(!user)store(null);emit();return user}).catch(function(){return null})},
onChange:function(f){L.push(f);return function(){L=L.filter(function(g){return g!==f})}}
};
window.PelluxAuth.invoke=function(name,body){name=String(name||"").replace(/^\\/+|\\/+$/g,"");var sl=name.indexOf("/");if(sl>0){var act=name.slice(sl+1);name=name.slice(0,sl);body=Object.assign({},body||{});if(act&&!body.action)body.action=act;}if(["bot-control","bot-tick","lbank-balance","mail-store","app-admin","app-data","send-email","app-db"].indexOf(name)<0)return Promise.reject(new Error("Unknown Pellux function"));var t=tok();if(!t)return Promise.reject(new Error("Sign in to your project first"));return fetch(B+"/api/public/project-fn/"+P+"/"+name,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+t},body:JSON.stringify(body||{})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Pellux function failed");return j})})};
window.pelluxAI={chat:function(messages,opts){opts=opts||{};var t=tok();if(!t)return Promise.reject(new Error("Sign in to your project first"));var b={messages:typeof messages==="string"?[{role:"user",content:messages}]:messages};if(opts.model)b.model=opts.model;if(opts.provider)b.provider=opts.provider;return fetch(B+"/api/public/project-ai/"+P+"/chat",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+t},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message||j.error||"AI request failed");return j.choices&&j.choices[0]&&j.choices[0].message?j.choices[0].message.content:""})})}};
window.PelluxAuth.sendEmail=function(to,subject,message){return window.PelluxAuth.invoke("send-email",{to:to,subject:subject,message:message})};
window.PelluxAuth.domainMarketplace=function(body){var t=tok();if(!t)return Promise.reject(new Error("Sign in to your project first"));return fetch(B+"/api/public/domains/"+P,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(Object.assign({},body||{},{token:t}))}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Marketplace request failed");return j})})};
window.PelluxAuth.realtime={on:function(table,cb){if(!RT.url||!RT.key||typeof WebSocket==="undefined")return function(){};var ws,hb,stop=false,ref=0,topic="realtime:app:"+P+":"+table;function open(){ws=new WebSocket(RT.url.replace(/^http/,"ws")+"/realtime/v1/websocket?apikey="+encodeURIComponent(RT.key)+"&vsn=1.0.0");ws.onopen=function(){ws.send(JSON.stringify({topic:topic,event:"phx_join",payload:{config:{broadcast:{self:false},private:false}},ref:String(++ref)}));hb=setInterval(function(){try{ws.send(JSON.stringify({topic:"phoenix",event:"heartbeat",payload:{},ref:String(++ref)}))}catch(e){}},25000)};ws.onmessage=function(m){try{var d=JSON.parse(m.data);if(d.event==="broadcast"&&d.payload&&d.payload.event==="change")cb(d.payload.payload)}catch(e){}};ws.onclose=function(){clearInterval(hb);if(!stop)setTimeout(open,3000)}}open();return function(){stop=true;clearInterval(hb);try{ws.close()}catch(e){}}}};
window.PelluxAuth.db={from:function(table){function go(q){q.table=table;var t=tok(),h={"Content-Type":"application/json"};if(t)h.Authorization="Bearer "+t;return fetch(B+"/api/public/project-fn/"+P+"/app-db",{method:"POST",headers:h,body:JSON.stringify({action:"query",query:q})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Database request failed");return j.data})})}return{select:function(o){o=o||{};return go({op:"select",where:o.where,order:o.order,ascending:o.ascending,limit:o.limit})},insert:function(v){return go({op:"insert",values:v})},update:function(where,v){return go({op:"update",where:where,values:v})},delete:function(where){return go({op:"delete",where:where})}}}};
window.PelluxAuth.db={from:function(table){function go(q){q.table=table;var t=tok(),h={"Content-Type":"application/json"};if(t)h.Authorization="Bearer "+t;return fetch(B+"/api/public/project-fn/"+P+"/app-db",{method:"POST",headers:h,body:JSON.stringify({action:"query",query:q})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Database request failed");return j.data})})}return{select:function(o){o=o||{};return go({op:"select",where:o.where,order:o.order,ascending:o.ascending,limit:o.limit})},insert:function(v){return go({op:"insert",values:v})},update:function(where,v){return go({op:"update",where:where,values:v})},delete:function(where){return go({op:"delete",where:where})}}}};
window.PelluxAuth.methods=call({action:"config"}).then(function(c){C=c;return c}).catch(function(){return C});
window.PelluxAuth.ready=window.PelluxAuth.getUser();
})();`;

export const Route = createFileRoute("/pellux-auth.js")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const base = /localhost|lovable\.app/.test(origin) ? origin : PROJECT_PAGE_BASE;
        const rt = { url: process.env["SUPABASE_URL"] ?? "", key: process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "" };
        return new Response(sdk(base, rt), {
          headers: {
            "content-type": "application/javascript; charset=utf-8",
            "access-control-allow-origin": "*",
            "cache-control": "public, max-age=300",
          },
        });
      },
    },
  },
});
