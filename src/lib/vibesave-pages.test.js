import { describe, it, expect } from 'vitest';
import { manageVibeSavePages } from './vibesave-pages.server';
const project='4cbbd551-5c10-459f-816c-90bfaa1ef40a';
function db(existing=null, conflict=false) {
 let saved=''; const client={from(table){const q={select(){return q},match(){return q},eq(){return q},maybeSingle:async()=>({data:table==='projects'?{user_id:'owner'}:existing}),update(v){saved=v.content;return q},insert(v){saved=v.content;return q},then(resolve){resolve({data:conflict?[]:[{id:'file'}]})}};return q}};return {client, saved:()=>saved};
}
describe('VibeSave information page editing',()=>{
 it('refuses non-owner edits before reading or writing',async()=>{expect((await manageVibeSavePages({},project,false,{action:'pages-save'})).status).toBe(403)});
 it('refuses access to other projects',async()=>{expect((await manageVibeSavePages({},'other',true,{})).status).toBe(403)});
 it('returns defaults when no saved page file exists',async()=>{expect((await manageVibeSavePages(db().client,project,true,{action:'pages-get'})).pages.contact.body).toContain('support@vibesave.xyz')});
 it('saves one page and preserves the other two',async()=>{const d=db();const r=await manageVibeSavePages(d.client,project,true,{action:'pages-save',page:'about',title:'Our story',body:'Real owner text'});expect(r.ok).toBe(true);expect(r.pages.about.body).toBe('Real owner text');expect(r.pages.contact.title).toBe('Contact Us');expect(d.saved()).toContain('Real owner text')});
 it('keeps HTML as JSON-encoded plain text, never executable source',async()=>{const d=db();await manageVibeSavePages(d.client,project,true,{action:'pages-save',page:'about',title:'About',body:'</script><script>alert("x")</script>'});const stored=JSON.parse(d.saved().replace(/^[\s\S]*?export default /,'').replace(/;\s*$/,''));expect(stored.about.body).toBe('</script><script>alert("x")</script>')});
 it.each([{page:'unknown',title:'Title',body:'Text'},{page:'about',title:'',body:'Text'},{page:'about',title:'Title',body:'x'.repeat(8001)}])('rejects invalid edit %j',async(edit)=>{const d=db();expect((await manageVibeSavePages(d.client,project,true,{action:'pages-save',...edit})).status).toBe(400);expect(d.saved()).toBe('')});
 it('does not overwrite malformed saved content',async()=>{expect((await manageVibeSavePages(db({id:'f',content:'broken'}).client,project,true,{action:'pages-save'})).status).toBe(503)});
 it('reports concurrent changes rather than claiming a save',async()=>{expect((await manageVibeSavePages(db(null,true).client,project,true,{action:'pages-save',page:'about',title:'About',body:'Text'})).status).toBe(409)});
});
