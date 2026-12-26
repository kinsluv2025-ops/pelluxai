"""Run the actual published Giftedone FilledVolumeChart with isolated fill responses, never trades."""
import asyncio, json, re, subprocess
from pathlib import Path
from urllib.parse import quote
from playwright.async_api import async_playwright, expect
OUT=Path(__file__).parent

def html():
    live=subprocess.check_output(['curl','-fsSL','https://pelluxai.com/p/giftedone'],text=True)
    imports=json.loads(re.search(r'<script type="importmap">(.*?)</script>',live,re.S).group(1))['imports']
    imports['fill-card']=imports['@pellux-src/src/components/FilledVolumeChart.tsx']
    imports['react-dom/client']='https://esm.sh/react-dom@18.3.1/client?external=react'
    imports['@pellux-src/src/hooks/useAuth.ts']='data:text/javascript,'+quote('const user={id:"test-account"};export function useAuth(){return {user}}')
    imports['@pellux-src/src/integrations/supabase/client.ts']='data:text/javascript,'+quote('''export const supabase={functions:{invoke:async(name,{body:args})=>{window.__reads.push({name,args});if(window.__mode==='error')return {data:[],error:new Error('LBank fill history unavailable. Refresh to retry.')};return {data:{source:window.__mode==='legacy'?'accepted_orders':'confirmed_lbank_fills',rows:window.__mode==='empty'?[]:[{hour:new Date().toISOString(),side:'buy',qty:2000000,notional:1.92},{hour:new Date().toISOString(),side:'sell',qty:1000000,notional:0.96}]},error:null};}}};''')
    return '<script src="https://cdn.tailwindcss.com"></script><div id="root" style="max-width:680px;margin:12px"></div><script type="importmap">'+json.dumps({'imports':imports})+'''</script><script type="module">
import theme from '@pellux-src/tailwind.config.ts';if(window.tailwind)window.tailwind.config=theme;import '@pellux-src/src/index.css';
import React from 'react';import {createRoot} from 'react-dom/client';import Card from 'fill-card';
window.__mode='error';window.__reads=[];createRoot(document.getElementById('root')).render(React.createElement(Card));
</script>'''

async def main():
    harness=html()
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        for width,height in [(390,695),(1280,1800)]:
            page=await browser.new_page(viewport={'width':width,'height':height});errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('console',lambda m:print('CONSOLE ERROR:',m.text) if m.type=='error' else None)
            await page.route('http://localhost:8080/__filled_volume_check',lambda r:r.fulfill(body=harness,content_type='text/html'))
            try:
                await page.goto('http://localhost:8080/__filled_volume_check',wait_until='domcontentloaded')
                await expect(page.get_by_role('alert')).to_have_text('LBank fill history unavailable. Refresh to retry.')
                await expect(page.get_by_text('Total filled: — USDT',exact=True)).to_be_visible()
                await expect(page.get_by_text('No filled trades in the last 24 hours.',exact=True)).to_have_count(0)
                await page.evaluate("window.__mode='success'")
                await page.get_by_role('button',name='Refresh',exact=True).click()
                await expect(page.get_by_text('Total filled: 2.8800 USDT',exact=True)).to_be_visible()
                await expect(page.get_by_text('1.9200 USDT',exact=True)).to_be_visible()
                await expect(page.get_by_text('0.9600 USDT',exact=True)).to_be_visible()
                await expect(page.get_by_role('alert')).to_have_count(0)
                await page.screenshot(path=str(OUT/f'fills-{width}.png'))
                await page.evaluate("window.__mode='empty'")
                await page.get_by_role('button',name='Refresh',exact=True).click()
                await expect(page.get_by_text('No filled trades in the last 24 hours.',exact=True)).to_be_visible()
                await expect(page.get_by_text('Total filled: 0.0000 USDT',exact=True)).to_be_visible()
                await page.evaluate("window.__mode='legacy'")
                await page.get_by_role('button',name='Refresh',exact=True).click()
                await expect(page.get_by_role('alert')).to_have_text('Publish Pellux AI to activate confirmed-fill reporting, then refresh. No estimated volume was used.')
                await expect(page.get_by_text('Total filled: — USDT',exact=True)).to_be_visible()
                await page.evaluate("window.__mode='error'")
                await page.get_by_role('button',name='Refresh',exact=True).click()
                await expect(page.get_by_role('alert')).to_be_visible()
                await expect(page.get_by_text('Total filled: — USDT',exact=True)).to_be_visible()
                assert await page.evaluate('window.__reads.every(r=>r.name==="bot-control" && r.args.filled===true && r.args.action==="volume-hourly")')
                assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
                assert not errors,errors
                print(f'PASS {width}px: real-fill totals; empty vs failure; recovery; zero trading/settings calls; no overflow')
            except Exception:
                print('FAILED at',page.url);print(await page.locator('body').aria_snapshot());print(errors)
                await page.screenshot(path=str(OUT/f'failure-{width}.png'));raise
            finally:await page.close()
        await browser.close()
asyncio.run(main())
