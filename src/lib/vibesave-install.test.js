import { describe, it, expect } from 'vitest';
import { manageVibeSaveInstall } from './vibesave-install.server';
import { VIBESAVE_INSTALL } from './vibesave-install';
const project='4cbbd551-5c10-459f-816c-90bfaa1ef40a';
function db(existing=null){let saved='';const client={from(table){const q={select(){return q},match(){return q},eq(){return q},maybeSingle:async()=>({data:table==='projects'?{user_id:'owner'}:existing}),update(v){saved=v.content;return q},insert(v){saved=v.content;return q},then(r){r({data:[{id:'f'}]})}};return q}};return {client,saved:()=>saved}}
describe('VibeSave install card editing',()=>{
 it('refuses non-owners',async()=>{expect((await manageVibeSaveInstall({},project,false,{})).status).toBe(403)});
 it('returns defaults',async()=>{expect((await manageVibeSaveInstall(db().client,project,true,{action:'install-get'})).card.androidLabel).toBe('Install on Android (Chrome)')});
 it('saves an https APK link',async()=>{const d=db();const r=await manageVibeSaveInstall(d.client,project,true,{action:'install-save',card:{...VIBESAVE_INSTALL,apkUrl:'https://example.com/v.apk'}});expect(r.ok).toBe(true);expect(d.saved()).toContain('https://example.com/v.apk')});
 it.each(['http://x.com/a.apk','javascript:alert(1)'])('rejects unsafe APK link %s',async(apkUrl)=>{const d=db();expect((await manageVibeSaveInstall(d.client,project,true,{action:'install-save',card:{...VIBESAVE_INSTALL,apkUrl}})).status).toBe(400);expect(d.saved()).toBe('')});
 it('rejects empty button labels',async()=>{expect((await manageVibeSaveInstall(db().client,project,true,{action:'install-save',card:{...VIBESAVE_INSTALL,androidLabel:''}})).status).toBe(400)});
});
