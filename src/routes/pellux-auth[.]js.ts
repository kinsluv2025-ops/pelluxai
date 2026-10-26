import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "@/lib/site";

// Drop-in SDK for apps built in Pellux projects:
// <script src="https://pelluxai.com/pellux-auth.js" data-project="PROJECT_ID"></script>
const sdk = (base: string) => `(function(){
var s=document.currentScript;var P=(s&&s.dataset.project)||window.PELLUX_PROJECT_ID;var B=${JSON.stringify(base)};
var K="pellux_auth_"+P;var L=[];var user=null;
function wn(){try{return JSON.parse(window.name||"{}")}catch(e){return {}}}
function store(t){try{t?localStorage.setItem(K,t):localStorage.removeItem(K);return}catch(e){}var o=wn();if(t)o[K]=t;else delete o[K];window.name=JSON.stringify(o)}
function tok(){try{return localStorage.getItem(K)}catch(e){return wn()[K]||null}}
function emit(){L.forEach(function(f){try{f(user)}catch(e){}})}
function call(b){b.projectId=P;return fetch(B+"/api/public/project-auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Request failed");return j})})}
function ok(r){store(r.token);user=r.user;emit();return r.user}
function id(x){return /^\\+/.test(x)?{phone:x.replace(/[\\s-]/g,"")}:{email:x}}
function social(p){return new Promise(function(res,rej){var w=window.open(B+"/project-auth/connect?project="+P+"&provider="+p,"pellux_auth","width=480,height=640");if(!w)return rej(new Error("Allow pop-ups to sign in"));
function h(e){if(e.origin!==B||!e.data||e.data.type!=="pellux-auth"||e.data.project!==P)return;window.removeEventListener("message",h);res(ok(e.data))}window.addEventListener("message",h)})}
window.PelluxAuth={
signUp:function(login,password,name){var b=id(login);b.action="signup";b.password=password;if(name)b.displayName=name;return call(b).then(ok)},
signIn:function(login,password){var b=id(login);b.action="signin";b.password=password;return call(b).then(ok)},
signInWithGoogle:function(){return social("google")},
signInWithApple:function(){return social("apple")},
signOut:function(){var t=tok();store(null);user=null;emit();return t?call({action:"signout",token:t}).catch(function(){}):Promise.resolve()},
getUser:function(){var t=tok();if(!t)return Promise.resolve(null);return call({action:"session",token:t}).then(function(r){user=r.user;if(!user)store(null);emit();return user}).catch(function(){return null})},
onChange:function(f){L.push(f);return function(){L=L.filter(function(g){return g!==f})}}
};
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
