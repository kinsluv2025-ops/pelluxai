import { describe, it, expect } from 'vitest';
import { gateProjectConsentHtml } from './project-consent-html';
import { transform } from 'sucrase';
import { readFileSync } from 'node:fs';
const marker='<meta name="vibesave-consent" content="1">';
const ad='<!-- pellux-custom-ads:start --><script>ad()</script><!-- pellux-custom-ads:end -->';
describe('project consent gating',()=>{
 it('holds VibeSave advertising inert while keeping its owner-managed code',()=>{
  const html=gateProjectConsentHtml(marker+ad);
  expect(html).toContain('<template data-consent-purpose="advertising"><script>ad()</script></template>');
 });
 it('does not change other projects',()=>expect(gateProjectConsentHtml(ad)).toBe(ad));
 it('does not wrap already gated scripts twice',()=>{
  const once=gateProjectConsentHtml(marker+ad);expect(gateProjectConsentHtml(once)).toBe(once);
 });
 it('preserves verification and necessary scripts',()=>{
  const necessary='<script src="/pellux-auth.js"></script><meta name="verification" content="ok">';
  expect(gateProjectConsentHtml(marker+necessary+ad)).toContain(necessary);
 });
});
describe('VibeSave separate choices',()=>{
 const source=readFileSync('src/project-templates/vibesave/consent.ts.txt','utf8');
 const code=transform(source,{transforms:['typescript','imports']}).code;
 function setup(gpc=false){
  const stored=new Map(); const events=new EventTarget(); const calls=[];
  const win={consentAskEverywhere:true,gtag:(...args)=>calls.push(args),addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)};
  const storage={getItem:k=>stored.get(k)??null,setItem:(k,v)=>stored.set(k,v)};
  const exports={};
  new Function('exports','window','navigator','localStorage',code)(exports,win,{globalPrivacyControl:gpc},storage);
  return {api:exports,calls,stored,win};
 }
 it('requires both unanswered purposes before tracking',async()=>{
  const {api}=setup();expect(await api.canTrack('analytics')).toBe(false);expect(await api.canTrack('advertising')).toBe(false);expect(await api.needsAnswer(['analytics','advertising'])).toBe(true);
 });
 it('analytics acceptance never grants advertising',async()=>{
  const {api}=setup();api.saveChoices({analytics:'granted',advertising:'denied'});
  expect(await api.canTrack('analytics')).toBe(true);expect(await api.canTrack('advertising')).toBe(false);
 });
 it('withdrawal applies to both purposes',async()=>{
  const {api}=setup();api.saveChoices({analytics:'granted',advertising:'granted'});api.saveChoices({analytics:'denied',advertising:'denied'});
  expect(await api.canTrack('analytics')).toBe(false);expect(await api.canTrack('advertising')).toBe(false);
 });
 it('privacy signals override stored acceptance',async()=>{
  const {api}=setup(true);api.saveChoices({analytics:'granted',advertising:'granted'});
  expect(await api.canTrack('advertising')).toBe(false);expect(await api.needsAnswer(['analytics','advertising'])).toBe(false);
 });
 it('notifies listeners when choices change in this tab',()=>{
  const {api}=setup();let changes=0;const stop=api.onConsentChange(()=>{changes++;});
  api.saveChoices({advertising:'denied'});expect(changes).toBe(1);stop();
 });
});
