"""Exercise the deployed Giftedone Admin with isolated, no-trading dependencies.

Copy this script to its own /tmp/browser folder before running it.
No account session, settings writes, exchange calls, or bot actions are used.
"""
import asyncio
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote, quote
from playwright.async_api import async_playwright, expect

LIVE = "https://pelluxai.com/p/giftedone"
OUT = Path(__file__).parent


def isolated_html():
    html = subprocess.check_output(["curl", "-fsSL", LIVE], text=True)
    imports = json.loads(re.search(r'<script type="importmap">(.*?)</script>', html, re.S).group(1))["imports"]
    admin_key = "@pellux-src/src/pages/Admin.tsx"
    admin = unquote(imports[admin_key].split(",", 1)[1])
    assert 'window.location.href = "/"' not in admin
    assert 'navigate("/")' in admin
    assert "57014" not in html and "OriginalBotControls" not in html
    names = re.findall(r'import\s+(.*?)\s+from\s+"([^"]+)"', admin)
    stubs = """import React from 'react';
const element = tag => ({children, ...props}) => React.createElement(tag,
  Object.fromEntries(Object.entries(props).filter(([k]) => ['onClick','disabled','type','value','onChange','id','className','htmlFor'].includes(k))), children);
"""
    for binding, path in names:
        if path in ("react", "react/jsx-runtime", "react-router-dom"):
            continue
        if path == "sonner":
            code = "export const toast={success(){},error(){}};"
        elif "useAuth" in path:
            code = "export const useAuth=()=>({user:null});"
        elif "useBotConfig" in path:
            code = "const config={}; export const useBotConfig=()=>({config,saving:false,saveConfig(){window.__writes++;},refetch:async()=>{}});"
        elif "useBotStats" in path:
            code = "export const useBotStats=()=>({stats:[],refetch:async()=>{}});"
        elif path.endswith("/client.ts"):
            code = "export const supabase={functions:{invoke(){throw Error('Unexpected live action');}}};"
        elif binding.startswith("{"):
            exported = [x.strip() for x in binding.strip("{} ").split(",") if x.strip()]
            code = stubs + "\n".join(f"export const {name}=element('{ 'button' if name == 'Button' else 'input' if name == 'Input' else 'label' if name == 'Label' else 'div' }');" for name in exported)
        else:
            code = "export default function Placeholder(){return null;}"
        imports[path] = "data:text/javascript;charset=utf-8," + quote(code)
    imports["react-dom/client"] = "https://esm.sh/react-dom@18.3.1/client?external=react"
    return '<div id="root"></div><script type="importmap">' + json.dumps({"imports": imports}) + """</script>
<script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import Admin from '@pellux-src/src/pages/Admin.tsx';
window.__writes=0;
createRoot(document.getElementById('root')).render(React.createElement(MemoryRouter,{initialEntries:['/admin']},
  React.createElement(Routes,null,
    React.createElement(Route,{path:'/admin',element:React.createElement(Admin)}),
    React.createElement(Route,{path:'/',element:React.createElement('h1',null,'Simulated Giftedone dashboard')}))));
</script>"""


async def main():
    harness = isolated_html()
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        for width, height in ((390, 626), (1280, 1800)):
            page = await browser.new_page(viewport={"width": width, "height": height})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda message: print("CONSOLE:", message.text) if message.type == "error" else None)
            await page.route("http://localhost:8080/__giftedone_navigation_check", lambda route: route.fulfill(body=harness, content_type="text/html"))
            try:
                await page.goto("http://localhost:8080/__giftedone_navigation_check", wait_until="domcontentloaded")
                await expect(page.get_by_role("button", name="View Dashboard", exact=True)).to_be_visible()
                await page.get_by_role("button", name="View Dashboard", exact=True).click()
                await expect(page.get_by_role("heading", name="Simulated Giftedone dashboard", exact=True)).to_be_visible()
                assert page.url == "http://localhost:8080/__giftedone_navigation_check"
                assert await page.evaluate("window.__writes") == 0
                assert not errors, errors
                print(f"PASS {width}px: deployed Admin button navigates internally; zero writes or runtime errors")
            except Exception:
                print("PAGE ERRORS:", errors)
                print(await page.locator("body").aria_snapshot())
                await page.screenshot(path=str(OUT / f"failure-{width}.png"))
                raise
            finally:
                await page.close()
        page = await browser.new_page(viewport={"width": 390, "height": 626})
        await page.goto(LIVE, wait_until="domcontentloaded")
        await expect(page.get_by_role("button", name="Sign In", exact=True)).to_be_visible()
        await page.screenshot(path=str(OUT / "live-signin.png"))
        print("PASS live Giftedone sign-in visible; authenticated LBank check not attempted")
        await browser.close()


asyncio.run(main())