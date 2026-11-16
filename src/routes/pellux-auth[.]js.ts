import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "@/lib/site";

// Drop-in SDK for apps built in Pellux projects:
// <script src="https://pelluxai.com/pellux-auth.js" data-project="PROJECT_ID"></script>
const sdk = (base: string) => `(function(){
var s=document.currentScript;var P=(s&&s.dataset.project)||window.PELLUX_PROJECT_ID;var B=${JSON.stringify(base)};
var C={email:true,phone:true,google:true,apple:true,googleCustom:false};var K="pellux_auth_"+P;var L=[];var user=null;
function wn(){try{return JSON.parse(window.name||"{}")}catch(e){return {}}}
function store(t){try{t?localStorage.setItem(K,t):localStorage.removeItem(K);return}catch(e){}var o=wn();if(t)o[K]=t;else delete o[K];window.name=JSON.stringify(o)}
function tok(){try{return localStorage.getItem(K)}catch(e){return wn()[K]||null}}
function emit(){L.forEach(function(f){try{f(user)}catch(e){}})}
function call(b){b.projectId=P;return fetch(B+"/api/public/project-auth",{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Request failed");return j})})}
function ok(r){if(r&&r.verificationRequired)return {verificationRequired:true,email:r.email};store(r.token);user=r.user;emit();return r.user}
function id(x){return /^\\+/.test(x)?{phone:x.replace(/[\\s-]/g,"")}:{email:x}}
function nonce(){var a=new Uint8Array(24);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(b){return("0"+b.toString(16)).slice(-2)}).join("")}
function social(p){return new Promise(function(res,rej){var n=nonce(),fin=false,t0=Date.now();var u=(p==="google"&&C&&C.googleCustom)?B+"/api/public/project-auth/google/start?project="+P+"&nonce="+n:B+"/project-auth/connect?project="+P+"&provider="+p+"&nonce="+n;var w=window.open(u,"pellux_auth","width=480,height=680");if(!w)return rej(new Error("Allow pop-ups to sign in"));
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
requestPasswordReset:function(email){return call({action:"forgot",email:email})},
resetPassword:function(email,code,password){return call({action:"reset",email:email,code:String(code).trim(),password:password}).then(ok)},
getUser:function(){var t=tok();if(!t)return Promise.resolve(null);return call({action:"session",token:t}).then(function(r){user=r.user;if(!user)store(null);emit();return user}).catch(function(){return null})},
onChange:function(f){L.push(f);return function(){L=L.filter(function(g){return g!==f})}}
};
window.PelluxAuth.invoke=function(name,body){name=String(name||"").replace(/^\\/+|\\/+$/g,"");var sl=name.indexOf("/");if(sl>0){var act=name.slice(sl+1);name=name.slice(0,sl);body=Object.assign({},body||{});if(act&&!body.action)body.action=act;}if(["bot-control","bot-tick","lbank-balance","mail-store","app-admin"].indexOf(name)<0)return Promise.reject(new Error("Unknown Pellux function"));var t=tok();if(!t)return Promise.reject(new Error("Sign in to your project first"));return fetch(B+"/api/public/project-fn/"+P+"/"+name,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+t},body:JSON.stringify(body||{})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Pellux function failed");return j})})};
window.pelluxAI={chat:function(messages,opts){opts=opts||{};var t=tok();if(!t)return Promise.reject(new Error("Sign in to your project first"));var b={messages:typeof messages==="string"?[{role:"user",content:messages}]:messages};if(opts.model)b.model=opts.model;if(opts.provider)b.provider=opts.provider;return fetch(B+"/api/public/project-ai/"+P+"/chat",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+t},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.message||j.error||"AI request failed");return j.choices&&j.choices[0]&&j.choices[0].message?j.choices[0].message.content:""})})}};
window.PelluxAuth.methods=call({action:"config"}).then(function(c){C=c;return c}).catch(function(){return C});
window.PelluxAuth.ready=window.PelluxAuth.getUser();
})();`;

export const Route = createFileRoute("/pellux-auth.js")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const base = /localhost|lovable\.app/.test(origin) ? origin : SITE_URL;
        return new Response(sdk(base), {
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
