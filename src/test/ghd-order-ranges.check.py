"""Check the actual order range template with isolated account responses. No exchange actions.
Copy to its own /tmp/browser folder; card.js is compiled from the saved template beside it.
"""
import asyncio, json, re, subprocess
from pathlib import Path
from urllib.parse import quote
from playwright.async_api import async_playwright, expect
OUT = Path(__file__).parent

def html():
    live = subprocess.check_output(['curl','-fsSL','https://pelluxai.com/p/giftedone'], text=True)
    imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', live,re.S).group(1))['imports']
    imports['range-card'] = 'data:text/javascript;charset=utf-8,' + quote((OUT/'card.js').read_text())
    imports['react-dom/client'] = 'https://esm.sh/react-dom@18.3.1/client?external=react'
    stubs = """import React from 'react';
const el=tag=>({children,...p})=>React.createElement(tag,p,children);
export const Button=({variant,...p})=>React.createElement('button',p);
export const Input=el('input'); export const Label=el('label');
export const Switch=({checked,onCheckedChange,...p})=>React.createElement('button',{...p,role:'switch','aria-checked':checked,onClick:()=>onCheckedChange(!checked)});
export const Card=el('section');export const CardContent=el('div');export const CardDescription=el('p');export const CardHeader=el('header');export const CardTitle=el('h2');
"""
    for name in ['button','input','label','switch','card']:
        imports['@/components/ui/'+name]='data:text/javascript;charset=utf-8,'+quote(stubs)
    client="""export const supabase={functions:{invoke:async (_name,{body})=>{
      if(body.action==='get-config')return window.__readFailure?{error:{message:'failed'}}:{data:{config:window.__cfg,running:true}};
      if(body.action!=='set-order-ranges')throw Error('Unexpected bot action');
      window.__writes.push(body);
      if(window.__fail)return {data:{ok:false,error:'Save rejected. Retry.'}};
      window.__cfg={...window.__cfg,...body.config};return {data:{ok:true}};
    }}};"""
    imports['@/integrations/supabase/client']='data:text/javascript;charset=utf-8,'+quote(client)
    return '<style>body{font-family:system-ui;margin:18px}input{display:block;max-width:100%;box-sizing:border-box}section{max-width:680px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.space-y-5>*{margin-bottom:20px}button{padding:10px}</style><div id="root"></div><script type="importmap">'+json.dumps({'imports':imports})+'''</script><script type="module">
import React from 'react';import {createRoot} from 'react-dom/client';import Card from 'range-card';
window.__cfg={qty:'6538768',spread_pct:'0.5'};window.__writes=[];window.__fail=false;window.__readFailure=false;
createRoot(document.getElementById('root')).render(React.createElement(Card));
</script>'''

async def main():
    harness=html()
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        for width,height in [(390,626),(1280,1800)]:
            page=await browser.new_page(viewport={'width':width,'height':height}); errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('console',lambda m:print('CONSOLE:',m.text) if m.type=='error' else None)
            await page.route('http://localhost:8080/__order_ranges_check',lambda r:r.fulfill(body=harness,content_type='text/html'))
            try:
                await page.goto('http://localhost:8080/__order_ranges_check',wait_until='domcontentloaded')
                await expect(page.get_by_role('button',name='Reload ranges',exact=True)).to_be_enabled()
                await expect(page.get_by_label('Minimum spread %',exact=True)).to_be_disabled()
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_role('switch',name='Vary spread per order',exact=True).click()
                await page.get_by_label('Minimum spread %',exact=True).fill('0.5')
                await page.get_by_label('Maximum spread %',exact=True).fill('0.1')
                await page.get_by_role('button',name='Save order ranges',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Spread must be 0.05–5%, with minimum no greater than maximum.')
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_label('Minimum spread %',exact=True).fill('0.1')
                await page.get_by_label('Maximum spread %',exact=True).fill('0.5')
                await page.get_by_role('switch',name='Vary size per order',exact=True).click()
                await page.get_by_label('Minimum size (GHD)',exact=True).fill('2000000')
                await page.get_by_label('Maximum size (GHD)',exact=True).fill('8000000')
                page.once('dialog',lambda d:d.dismiss())
                await page.get_by_role('button',name='Save order ranges',exact=True).click()
                assert await page.evaluate('window.__writes.length')==0
                await page.evaluate('window.__fail=true')
                page.once('dialog',lambda d:d.accept())
                await page.get_by_role('button',name='Save order ranges',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Save rejected. Retry.')
                await expect(page.get_by_label('Minimum size (GHD)',exact=True)).to_have_value('2000000')
                await page.evaluate('window.__fail=false')
                page.once('dialog',lambda d:d.accept())
                await page.get_by_role('button',name='Save order ranges',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Order ranges saved. They apply on the next run if the bot is running.')
                writes=await page.evaluate('window.__writes')
                assert len(writes)==2 and all(w['action']=='set-order-ranges' and len(w['config'])==6 for w in writes)
                assert await page.evaluate('window.__cfg.qty')=='6538768'
                assert await page.evaluate('window.__cfg.spread_pct')=='0.5'
                await page.get_by_role('button',name='Reload ranges',exact=True).click()
                await expect(page.get_by_role('button',name='Reload ranges',exact=True)).to_be_enabled()
                await expect(page.get_by_label('Maximum size (GHD)',exact=True)).to_have_value('8000000')
                assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
                await page.screenshot(path=str(OUT/f'ranges-{width}.png'))
                await page.evaluate('window.__readFailure=true')
                await page.get_by_role('button',name='Reload ranges',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Could not load order ranges. Retry before saving.')
                assert not errors,errors
                print(f'PASS {width}px: no writes on open; validation, confirmation, failed-save retry, atomic payload, reload, no overflow')
            except Exception:
                print(await page.locator('body').aria_snapshot()); print(errors)
                await page.screenshot(path=str(OUT/f'failure-{width}.png'));raise
            finally: await page.close()
        await browser.close()
asyncio.run(main())
