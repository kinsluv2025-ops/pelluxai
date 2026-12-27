"""Check the saved Giftedone active trade card with isolated no-exchange reads and saves."""
import asyncio, json, re, subprocess
from pathlib import Path
from urllib.parse import quote
from playwright.async_api import async_playwright, expect
OUT = Path(__file__).parent

def html():
    live = subprocess.check_output(['curl','-fsSL','https://pelluxai.com/p/giftedone'], text=True)
    imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', live,re.S).group(1))['imports']
    imports['range-card'] = imports['@pellux-src/src/components/ActiveTradeCard.tsx']
    imports['react-dom/client'] = 'https://esm.sh/react-dom@18.3.1/client?external=react'
    client="""export const supabase={functions:{invoke:async (_name,{body})=>{
      if(body.action==='get-config')return window.__readFailure?{error:{message:'failed'}}:{data:{config:window.__cfg,running:window.__running}};
      if(body.action!=='set-active-trade')throw Error('Unexpected bot action');
      window.__writes.push(body);
      if(window.__fail)return {data:{ok:false,error:'Save rejected. Retry.'}};
      window.__cfg={...window.__cfg,...body.config};return {data:{ok:true}};
    }}};"""
    imports['@pellux-src/src/integrations/supabase/client.ts']='data:text/javascript;charset=utf-8,'+quote(client)
    return '<script src="https://cdn.tailwindcss.com"></script><div id="root" style="max-width:680px;margin:18px"></div><script type="importmap">' +json.dumps({'imports':imports})+'''</script><script type="module">
import theme from '@pellux-src/tailwind.config.ts'; if(window.tailwind)window.tailwind.config=theme; import '@pellux-src/src/index.css';
import React from 'react';import {createRoot} from 'react-dom/client';import Card from 'range-card';
window.__cfg={qty:'6538768',spread_pct:'0.5'};window.__writes=[];window.__fail=false;window.__readFailure=false;window.__running=true;
createRoot(document.getElementById('root')).render(React.createElement(Card));
</script>'''

async def main():
    harness=html()
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        for width,height in [(390,626),(1280,1800)]:
            page=await browser.new_page(viewport={'width':width,'height':height}); errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            await page.route('http://localhost:8080/__active_trade_check',lambda r:r.fulfill(body=harness,content_type='text/html'))
            try:
                await page.goto('http://localhost:8080/__active_trade_check',wait_until='domcontentloaded')
                await expect(page.get_by_role('button',name='Reload active trades',exact=True)).to_be_enabled()
                await expect(page.get_by_role('button',name='Turn ON',exact=True)).to_have_attribute('aria-pressed','false')
                await expect(page.get_by_text('Saved: OFF.',exact=True)).to_be_visible()
                await page.get_by_role('button',name='Turn ON',exact=True).screenshot(path=str(OUT/f'on-button-{width}.png'))
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('Active trades are off. Enable and save your limits to allow checks.')
                await expect(page.get_by_label('Maximum per trade (USDT)',exact=True)).to_be_disabled()
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_role('button',name='Turn ON',exact=True).click()
                await expect(page.get_by_role('button',name='Turn OFF',exact=True)).to_have_attribute('aria-pressed','true')
                await expect(page.get_by_text('Selected: ON — not saved yet.',exact=True)).to_be_visible()
                await page.get_by_role('button',name='Turn OFF',exact=True).screenshot(path=str(OUT/f'off-button-{width}.png'))
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_role('button',name='Turn OFF',exact=True).click()
                await expect(page.get_by_role('button',name='Turn ON',exact=True)).to_be_enabled()
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_role('button',name='Turn ON',exact=True).click()
                await page.get_by_role('button',name='Save active trade settings',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Maximum per trade must be 1–1000 USDT.')
                assert await page.evaluate('window.__writes.length')==0
                await page.get_by_label('Maximum per trade (USDT)',exact=True).fill('5')
                await page.get_by_label('Daily limit, both sides (USDT)',exact=True).fill('250000')
                await page.get_by_label('Seconds between active trades',exact=True).fill('30')
                await page.get_by_label('Maximum distance from market %',exact=True).fill('0.5')
                page.once('dialog',lambda d:d.dismiss())
                await page.get_by_role('button',name='Save active trade settings',exact=True).click()
                assert await page.evaluate('window.__writes.length')==0
                await page.evaluate('window.__fail=true')
                page.once('dialog',lambda d:d.accept())
                await page.get_by_role('button',name='Save active trade settings',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Save rejected. Retry.')
                await expect(page.get_by_label('Maximum per trade (USDT)',exact=True)).to_have_value('5')
                await page.evaluate('window.__fail=false')
                page.once('dialog',lambda d:d.accept())
                await page.get_by_role('button',name='Save active trade settings',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Active trade settings saved. They apply on the next run if the bot is running.')
                writes=await page.evaluate('window.__writes')
                assert len(writes)==2 and all(w['action']=='set-active-trade' and len(w['config'])==5 for w in writes)
                assert await page.evaluate('window.__cfg.qty')=='6538768'
                assert await page.evaluate('window.__cfg.spread_pct')=='0.5'
                assert writes[-1]['config']['active_trade_every_sec']=='30'
                await page.get_by_label('Daily limit, both sides (USDT)',exact=True).screenshot(path=str(OUT/f'daily-{width}.png'))
                await page.get_by_label('Seconds between active trades',exact=True).screenshot(path=str(OUT/f'seconds-{width}.png'))
                await expect(page.get_by_test_id('active-trade-last')).to_contain_text('Waiting for the next scheduled bot check')
                await page.evaluate('window.__cfg.active_trade_last=JSON.stringify({skipped:"waiting_for_interval",remainingSeconds:20})')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_test_id('active-trade-last')).to_contain_text('20 seconds remained')
                await page.evaluate('window.__cfg.active_trade_last=JSON.stringify({skipped:"active_trade_failed"})')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('Could not complete the active trade check. Review Trading Activity.')
                await page.evaluate('window.__running=false')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('The bot is stopped. No active trades are being checked.')
                await page.evaluate('window.__running=true;window.__cfg.active_trade_last=JSON.stringify({skipped:"nearest_order_is_your_own"})')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('Your own order is at the nearest price. Skipped to prevent self-trading.')
                await page.evaluate('window.__cfg.active_trade_last=JSON.stringify({side:"buy",skipped:"nearest_order_is_your_own",other:{side:"sell",skipped:"nearest_order_too_far"}})')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('No active trade sent — both sides were checked. Buy: Your own order is at the nearest price. Skipped to prevent self-trading. Sell: The nearest order is outside your chosen distance from the market price.')
                await expect(page.get_by_label('Daily limit, both sides (USDT)',exact=True)).to_have_value('250000')
                assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth')
                await page.screenshot(path=str(OUT/f'active-{width}.png'))
                await page.get_by_role('button',name='Turn OFF',exact=True).click()
                page.once('dialog',lambda d:d.accept())
                await page.get_by_role('button',name='Save active trade settings',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Active trade settings saved. They apply on the next run if the bot is running.')
                assert await page.evaluate('window.__cfg.active_trade_enabled')=='false'
                await expect(page.get_by_test_id('active-trade-last')).to_have_text('Active trades are off. Enable and save your limits to allow checks.')
                await page.evaluate('delete window.__cfg.active_trade_every_sec; window.__cfg.active_trade_every_min="5"')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_label('Seconds between active trades',exact=True)).to_have_value('300')
                await page.evaluate('window.__readFailure=true')
                await page.get_by_role('button',name='Reload active trades',exact=True).click()
                await expect(page.get_by_role('status')).to_have_text('Could not load active trade settings. Retry before saving.')
                await expect(page.get_by_role('button',name='Save active trade settings',exact=True)).to_be_disabled()
                await expect(page.get_by_role('button',name='Turn ON',exact=True)).to_be_disabled()
                assert not errors,errors
                print(f'PASS {width}px: off by default, no writes on open, validation, confirmation, save retry, atomic payload, reload, failure, disable and no overflow')
            except Exception:
                print(await page.locator('body').aria_snapshot()); print(errors)
                await page.screenshot(path=str(OUT/f'failure-{width}.png'));raise
            finally: await page.close()
        await browser.close()
asyncio.run(main())
