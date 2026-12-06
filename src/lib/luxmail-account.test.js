import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { transform } from 'sucrase';
import { hashPassword, verifyPassword } from './project-auth.server';

function load(source, imports) {
 const code = transform(source,{transforms:['typescript','imports']}).code;
 const exports = {}; new Function('exports','require',code)(exports, name=>imports[name]); return exports;
}
function dbMock(initial = {}) {
 const rows = new Map(Object.entries(initial)); const writes = [];
 const db = { from(table) { let filters={}, op='select', value, returning=false, likeFilter=null;
   const execute = ()=> { const match = [...rows.entries()].filter(([,row])=>row.table===table&&Object.entries(filters).every(([k,v])=>row[k]===v)&&(!likeFilter||String(row[likeFilter[0]]).includes(likeFilter[1].replaceAll('%',''))));
    if(op==='upsert'){rows.set(JSON.stringify([value.project_id,value.account_id,value.config_key]),{table,...value});writes.push(value);return {data:null,error:null};}
    if(op==='delete'){for(const [k]of match)rows.delete(k);return {data:returning?match.map(([,v])=>v):null,error:null};}
    if(op==='update'){for(const [k,r]of match)rows.set(k,{...r,...value});writes.push(value);return {data:returning?match.map(([,v])=>v):null,error:null};}
    return {data:match.map(([,v])=>v),error:null}; };
   const chain = { select(){returning=true;return chain;}, like(k,v){likeFilter=[k,v];return chain;},limit(){return chain;},match(v){Object.assign(filters,v);return chain;}, eq(k,v){filters[k]=v;return chain;}, maybeSingle:async()=>{const r=execute();return {...r,data:r.data?.[0]??null};}, upsert(v){op='upsert';value=v;return chain;}, update(v){op='update';value=v;return chain;},delete(){op='delete';return chain;},then(resolve,reject){return Promise.resolve(execute()).then(resolve,reject);} };return chain;
 }}; return {db,rows,writes};
}
const accountSource=readFileSync(new URL('./luxmail-account.server.ts',import.meta.url),'utf8');
const account=load(accountSource,{'zod':await import('zod'),'./project-auth.server':{hashPassword,verifyPassword}});
const billing=load(readFileSync(new URL('./luxmail-billing.server.ts',import.meta.url),'utf8'),{'./app-admin.server':await import('./app-admin.server'),'./stripe.server':{}});
describe('LuxMail account safeguards',()=>{
 test('mail preferences are scoped to exactly the current project and account',async()=>{
  const {db,rows,writes}=dbMock();
  const settings={name:'Marketing',signature:'Regards, Marketing',notifications:true,previewText:false};
  expect((await account.mailSettings(db,'project-one','mailbox-one',settings)).settings).toEqual(settings);
  expect(writes[0]?.project_id).toBe('project-one');expect(writes[0]?.account_id).toBe('mailbox-one');
  expect((await account.mailSettings(db,'project-two','mailbox-one')).settings.name).toBe('');
  expect((await account.mailSettings(db,'project-one','mailbox-two')).settings.name).toBe('');
 });
 test('invalid profile fields cannot be persisted',async()=>{const {db,writes}=dbMock();expect((await account.mailSettings(db,'p','a',{name:'x',signature:'',notifications:'yes',previewText:true})).error).toBeDefined();expect(writes.length).toBe(0);});
 test('recovery cannot use the locked mailbox or its receiving alias',async()=>{const {db}=dbMock();for(const email of ['marketing@pelluxai.com','marketing@inbox.pelluxai.com'])expect((await account.configureRecovery(db,'p',{id:'box',address:'marketing@pelluxai.com'},{email})).error).toBeDefined();});
 test('a reset code is single use and revokes old mailbox sessions',async()=>{
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('123456'))),b=>b.toString(16).padStart(2,'0')).join('');
  const {db,writes}=dbMock({box:{table:'app_mailboxes',project_id:'p',id:'box',address:'marketing@pelluxai.com',status:'active'},code:{table:'project_fn_config',project_id:'p',account_id:'box',config_key:'mail_recovery_code',config_value:JSON.stringify({hash,purpose:'reset',expires:Date.now()+60000})}});
  expect((await account.resetMailbox(db,'p','marketing@pelluxai.com','000000','new-password')).error).toBeDefined();
  expect(await account.resetMailbox(db,'p','marketing@pelluxai.com','123456','new-password')).toEqual({ok:true});
  const reset=writes.find(w=>'password_hash' in (w??{}));
  expect(reset?.session_hash).toBeNull();expect(reset?.session_expires_at).toBeNull();
  expect(await verifyPassword('new-password',reset?.password_hash)).toBe(true);
  expect((await account.resetMailbox(db,'p','marketing@pelluxai.com','123456','new-password')).error).toBeDefined();
 });
 test('a reset code is destroyed after five wrong guesses',async()=>{
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('123456'))),b=>b.toString(16).padStart(2,'0')).join('');
  const {db}=dbMock({box:{table:'app_mailboxes',project_id:'p',id:'box',address:'m@pelluxai.com',status:'active'},code:{table:'project_fn_config',project_id:'p',account_id:'box',config_key:'mail_recovery_code',config_value:JSON.stringify({hash,purpose:'reset',expires:Date.now()+60000})}});
  for(let i=0;i<5;i++) expect((await account.resetMailbox(db,'p','m@pelluxai.com',String(100000+i),'new-password')).error).toBeDefined();
  expect((await account.resetMailbox(db,'p','m@pelluxai.com','123456','new-password')).error).toBeDefined();
 });
 test('expired recovery codes never change a password',async()=>{const {db,writes}=dbMock({box:{table:'app_mailboxes',project_id:'p',id:'box',address:'marketing@pelluxai.com',status:'active'},code:{table:'project_fn_config',project_id:'p',account_id:'box',config_key:'mail_recovery_code',config_value:JSON.stringify({purpose:'reset',expires:1,hash:'bad'})}});expect((await account.resetMailbox(db,'p','marketing@pelluxai.com','123456','new-password')).error).toBeDefined();expect(writes.length).toBe(0);});
});
describe('LuxMail monthly pricing',()=>{
 test('Owner-set monthly price is $0.99 USD and Admin edits change the charged amount',()=>{expect(billing.DEFAULT_MAIL_PLAN.monthlyPrice).toBe('0.99');expect(billing.DEFAULT_MAIL_PLAN.monthlyCurrency).toBe('usd');expect(billing.monthlyAmount(billing.DEFAULT_MAIL_PLAN)).toBe(99);expect(billing.monthlyAmount({...billing.DEFAULT_MAIL_PLAN,monthlyPrice:'4.25'})).toBe(425);});
 test('empty zero invalid or unsupported monthly prices cannot be charged',()=>{for(const monthlyPrice of ['', '0','-1','1.001'])expect(billing.monthlyAmount({monthlyPrice,monthlyCurrency:'usd'})).toBeNull();expect(billing.monthlyAmount({monthlyPrice:'1',monthlyCurrency:'invalid'})).toBeNull();});
});
const reply=load(readFileSync(new URL('../project-templates/luxmail/reply-draft.ts.txt',import.meta.url),'utf8'),{});
describe('LuxMail received message actions',()=>{
 test('reply addresses the sender and includes the saved signature',()=>{expect(reply.replyDraft({from:'Sender <sender@example.com>',to:'marketing@pelluxai.com',subject:'Question',text:'Original message'},'reply','Marketing')).toEqual({to:'sender@example.com',subject:'Re: Question',text:'\n\nMarketing\n\n--- Sender <sender@example.com> wrote:\nOriginal message'});});
 test('forward requires a new recipient and does not duplicate a subject prefix',()=>{const draft=reply.replyDraft({from:'sender@example.com',to:'marketing@pelluxai.com',subject:'Fwd: Question',text:'Original'},'forward');expect(draft.to).toBe('');expect(draft.subject).toBe('Fwd: Question');});
});

const adminImports=await import('./app-admin.server');
function paymentTest(saved={status:'pending',checkoutId:'cs_test',amount:100,currency:'usd'},subChanges={}) {
 const project=billing.LUXMAIL_PROJECT;
 const {db,writes}=dbMock({account:{table:'project_accounts',project_id:project,id:'buyer'},subscription:{table:'project_fn_config',project_id:project,account_id:'buyer',config_key:'luxmail_subscription',config_value:JSON.stringify(saved)}});
 const calls=[];
 const stub={stripeSecretKey:async()=>true,stripeWebhookSecret:async()=>true,stripeRequest:async(path,params)=>{calls.push({path,params});if(path.startsWith('/subscriptions/'))return {id:'sub_test',status:'active',customer:'cus_test',metadata:{project_id:project,account_id:'buyer',purpose:'luxmail_monthly'},...subChanges};return {id:'cs_test',url:'https://checkout.stripe.com/c/pay/test'};}};
 const module=load(readFileSync(new URL('./luxmail-billing.server.ts',import.meta.url),'utf8'),{'./app-admin.server':adminImports,'./stripe.server':stub});return {db,writes,calls,module};
}
describe('LuxMail Stripe synchronization',()=>{
 const paid={id:'cs_test',mode:'subscription',payment_status:'paid',amount_total:100,currency:'usd',subscription:'sub_test',metadata:{purpose:'luxmail_monthly'}};
 test('monthly checkout uses the server-set price and interval',async()=>{const {module,db,writes,calls}=paymentTest({});await module.checkoutMail(db,{id:'buyer',email:'buyer@example.com'});expect(calls[0]?.params['line_items[0][price_data][unit_amount]']).toBe('99');expect(calls[0]?.params['line_items[0][price_data][recurring][interval]']).toBe('month');expect(JSON.parse(writes[0]?.config_value).status).toBe('pending');});
 test('only matching settled checkout activates the saved subscription',async()=>{const {module,db,writes}=paymentTest();expect(await module.applyMailBillingEvent(db,'checkout.session.completed',paid)).toBe(true);expect(JSON.parse(writes[0]?.config_value).status).toBe('active');expect(JSON.parse(writes[0]?.config_value).subscriptionId).toBe('sub_test');});
 test('unpaid wrong-amount wrong-currency or mismatched checkout never activates billing',async()=>{for(const change of [{payment_status:'unpaid'},{amount_total:99},{currency:'eur'},{id:'cs_other'}]){const {module,db,writes}=paymentTest();await module.applyMailBillingEvent(db,'checkout.session.completed',{...paid,...change});expect(writes.length).toBe(0);}});
 test('events for other projects cannot change LuxMail billing',async()=>{const {module,db,writes}=paymentTest(undefined,{metadata:{project_id:'another-project',purpose:'luxmail_monthly',account_id:'buyer'}});expect(await module.applyMailBillingEvent(db,'checkout.session.completed',paid)).toBe(false);expect(writes.length).toBe(0);});
 test('subscription deletion follows current Stripe state, not stale event status',async()=>{const {module,db,writes}=paymentTest({subscriptionId:'sub_test'}, {status:'canceled'});await module.applyMailBillingEvent(db,'customer.subscription.deleted',{id:'sub_test',metadata:{purpose:'luxmail_monthly'},status:'active'});expect(JSON.parse(writes[0]?.config_value).status).toBe('canceled');});
 test('payment and portal addresses only accept real HTTPS Stripe hosts',()=>{expect(billing.stripePaymentUrl('https://checkout.stripe.com/c/pay/test')).toBe('https://checkout.stripe.com/c/pay/test');for(const url of ['https://checkout.stripe.com.evil.com/test','javascript:alert(1)','http://billing.stripe.com/test','https://user:password@checkout.stripe.com/test'])expect(billing.stripePaymentUrl(url)).toBeNull();});
});

describe('LuxMail recovery delivery',()=>{
 test('suppressed recovery emails do not announce a send and remove unusable codes',async()=>{
  const source=accountSource.replace("await import('./email-templates/send-email')", "await Promise.resolve({sendTemplateEmail:async()=>({sent:false,reason:'recipient_suppressed'})})");
  const recovery=load(source,{'zod':await import('zod'),'./project-auth.server':{hashPassword,verifyPassword}});
  const {db,rows}=dbMock();
  await expect(recovery.configureRecovery(db,'p',{id:'box',address:'marketing@pelluxai.com'},{email:'recovery@example.com'})).rejects.toThrow('could not be sent');
  expect([...rows.values()].filter(r=>r.config_key==='mail_recovery_code').length).toBe(0);
 });
});

describe('LuxMail supplied Stripe button',()=>{test('keeps the supplied live monthly button and its dedicated publishable slot',()=>{expect(billing.DEFAULT_MAIL_BUTTON.stripeBuyButtonId).toBe('buy_btn_1UhV9XFpgmZLKYJP18wLt3u1');expect(adminImports.cleanPaymentSettings(billing.DEFAULT_MAIL_BUTTON).settings).toEqual(billing.DEFAULT_MAIL_BUTTON);expect(adminImports.cleanPaymentSettings({stripeBuyButtonKey:'sk_live_not_public'}).rejected).toEqual(['stripeBuyButtonKey']);});});

test('buy-button checkout activates only after Stripe confirms the paid Admin price',async()=>{
 const acct='11111111-2222-3333-4444-555555555555';const project=billing.LUXMAIL_PROJECT;
 const ok={id:'cs_b',mode:'subscription',payment_status:'paid',amount_total:99,currency:'usd',subscription:'sub_b',client_reference_id:'luxmail_'+acct};
 const run=async(session)=>{const {db,writes}=dbMock({account:{table:'project_accounts',project_id:project,id:acct}});
  const stub={stripeSecretKey:async()=>true,stripeWebhookSecret:async()=>true,stripeRequest:async(path)=>path.startsWith('/checkout/')?session:{id:'sub_b',status:'active',customer:'cus_b'}};
  const m=load(readFileSync(new URL('./luxmail-billing.server.ts',import.meta.url),'utf8'),{'./app-admin.server':adminImports,'./stripe.server':stub});
  await m.applyMailBillingEvent(db,'checkout.session.completed',{id:'cs_b',client_reference_id:'luxmail_'+acct});return writes;};
 expect(JSON.parse((await run(ok))[0].config_value).status).toBe('active');
 for(const bad of [{payment_status:'unpaid'},{amount_total:50},{currency:'eur'},{client_reference_id:'luxmail_x'}]) expect((await run({...ok,...bad})).length).toBe(0);
});
