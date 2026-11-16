// Luxmail version 23: exact repaired rendering and compose functions for regression tests.
const DOMPURIFY_CONFIG = {
 FORBID_TAGS: ['script','style','iframe','object','embed'],
 FORBID_ATTR: ['srcdoc'],
 ALLOW_DATA_ATTR: true
};

function safeSanitize(content){
 if(typeof DOMPurify!=="undefined"&&DOMPurify.sanitize){
  return DOMPurify.sanitize(String(content??""), DOMPURIFY_CONFIG);
 }
 return String(content??"").replace(/[&<>'"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"}[c]));
}

function setHtml(target, html){
 const el=typeof target==="string"?$(target):target;if(!el)return;
 if(typeof DOMPurify==="undefined" || !DOMPurify.sanitize){
  el.textContent=String(html??"");
  return;
 }
 const fragment=DOMPurify.sanitize(String(html??""), {...DOMPURIFY_CONFIG, RETURN_DOM_FRAGMENT:true});
 el.replaceChildren(fragment);
 el.querySelectorAll("select").forEach(dedupeSelectOptions);
}

// Data actions are interpreted against a closed list, never executed as JavaScript.
function runSafeAction(source, element){
 const handlers={ai,aiSummary,applyLandingDomain,closeC,closeDlg,copyText,deleteAlias,deleteDomain,deleteMailbox,deleteMsg,deleteTeamMember,fillAdminCreds,finishSignupWizard,go,goHome,handleLogin,handleRegister,launchApp,openAddAliasDlg,openAddDomainDlg,openAddMailboxDlg,openAddTeamMemberDlg,openAuthModal,openC,openDnsModal,openNewInvoiceDlg,openPrivacyModal,quickLoginAdmin,replyMsg,saveDraft,saveManualInvoice,saveNewAlias,saveNewDomain,saveNewMailbox,savePaymentSettings,saveTeamMember,selectMsg,send,setAdminTab,setFolder,signOut,startSignupWithDomain,startSignupWithPlan,startSignupWizard,switchAuthTab,switchBox,toggleStar,toggleTheme,verifyDomainDns,wizardNextStep1,wizardNextStep2,updateLandingPreview,updateWzPreview,renderSignupStep,save};
 if(source==="document.querySelector('.app').classList.remove('reading')"){
  document.querySelector('.app')?.classList.remove('reading');return;
 }
 if(source==="document.querySelector('.side').classList.toggle('open')"){
  document.querySelector('.side')?.classList.toggle('open');return;
 }
 const plan=/^wizardState\.plan='(Starter|Business Pro|Enterprise)';renderSignupStep\(\)$/.exec(source);
 if(plan){wizardState.plan=plan[1];renderSignupStep();return;}
 const step=/^wizardState\.step=([12]);renderSignupStep\(\)$/.exec(source);
 if(step){wizardState.step=Number(step[1]);renderSignupStep();return;}
 const gateway=/^S\.paymentSetup\.activeGateway='(stripe|paypal|paystack|bank)';save\(\)$/.exec(source);
 if(gateway){S.paymentSetup.activeGateway=gateway[1];save();return;}
 const calls=[];
 let remaining=source.trim();
 while(remaining){
  const match=/^([A-Za-z][A-Za-z0-9]*)\(((?:'[^'\\]*'|this(?:\.value|\.selectedIndex)?|-?\d+|[\s,])*)\)\s*(;|$)/.exec(remaining);
  if(!match || !Object.prototype.hasOwnProperty.call(handlers,match[1])) return;
  const args=[];let raw=match[2].trim();
  while(raw){
   const arg=/^('([^'\\]*)'|this\.value|this\.selectedIndex|this|-?\d+)\s*(,|$)/.exec(raw);
   if(!arg)return;
   const token=arg[1];
   args.push(token.startsWith("'")?arg[2]:token==='this'?element:token==='this.value'?element.value:token==='this.selectedIndex'?element.selectedIndex:Number(token));
   raw=raw.slice(arg[0].length).trim();
   if(arg[3]===',' && !raw)return;
  }
  calls.push([handlers[match[1]],args]);remaining=remaining.slice(match[0].length).trim();
 }
 for(const [handler,args] of calls)handler(...args);
}
for(const event of ['click','input','change']){
 document.addEventListener(event,e=>{
  const element=e.target instanceof Element?e.target.closest('[data-action-'+event+']'):null;
  if(element)runSafeAction(element.getAttribute('data-action-'+event)||'',element);
 });
}

function openC(prefill = {}){
 const boxes = S.boxes || [];
 const fromSelect = $("cFrom");
 if(fromSelect){
  const uniqueAddresses = Array.from(new Set(boxes.map(b => b.addr)));
  fromSelect.replaceChildren(...uniqueAddresses.map(addr => {
   const option=document.createElement('option');
   option.value=String(addr??'');
   option.textContent=String(addr??'');
   option.selected=addr===S.cur;
   return option;
  }));
  dedupeSelectOptions(fromSelect);
 }

 if($("cTo")) $("cTo").value = prefill.to || "";
 if($("cCc")) $("cCc").value = prefill.cc || "";
 if($("cSub")) $("cSub").value = prefill.sub || "";
 if($("cBody")) $("cBody").value = prefill.body || "";

 $("cm").classList.add("show");
}
