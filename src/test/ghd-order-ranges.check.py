"""Check the actual order range template with isolated account responses. No exchange actions.
Copy to its own /tmp/browser folder; reads the actual published card and theme.
"""
import asyncio, json, re, subprocess
from pathlib import Path
from urllib.parse import quote
from playwright.async_api import async_playwright, expect
OUT = Path(__file__).parent

def html():
    live = subprocess.check_output(['curl','-fsSL','https://pelluxai.com/p/giftedone'], text=True)
    imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', live,re.S).group(1))['imports']
    imports['range-card'] = imports['@pellux-src/src/components/OrderRangesCard.tsx']
    imports['react-dom/client'] = 'https://esm.sh/react-dom@18.3.1/client?external=react'
    client="""export const supabase={functions:{invoke:async (_name,{body})=>{
      if(body.action==='get-config')return window.__readFailure?{error:{message:'failed'}}:{data:{config:window.__cfg,running:true}};
      if(body.action!=='set-order-ranges')throw Error('Unexpected bot action');
      window.__writes.push(body);
      if(window.__fail)return {data:{ok:false,error:'Save rejected. Retry.'}};
      window.__cfg={...window.__cfg,...body.config};return {data:{ok:true}};
    }}};"""
    imports['@pellux-src/src/integrations/supabase/client.ts']='data:text/javascript;charset=utf-8,'+quote(client)
    return '<script src="https://cdn.tailwindcss.com"></script><div id="root" style="max-width:680px;margin:18px"></div><script type="importmap">' +json.dumps({'imports':imports})+'''</script><script type="module">
import theme from '@pellux-src/tailwind.config.ts'; if(window.tailwind)window.tailwind.config=theme; import '@pellux-src/src/index.css';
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
                await expect(page.get_by_role('button',name='Save order ranges',exact=True)).to_be_disabled()
                assert not errors,errors
                print(f'PASS {width}px: no writes on open; validation, confirmation, failed-save retry, atomic payload, reload, no overflow')
            except Exception:
                print(await page.locator('body').aria_snapshot()); print(errors)
                await page.screenshot(path=str(OUT/f'failure-{width}.png'));raise
            finally: await page.close()
        await browser.close()
asyncio.run(main())
