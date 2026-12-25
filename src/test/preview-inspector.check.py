import asyncio
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
URL="http://localhost:8080/build/a3fc97ef-059c-451a-ac0f-61cdb2011037"
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True)
        ctx=await signed_in_context(b, viewport={"width":1280,"height":1800})
        page=await ctx.new_page()
        errs=[]; page.on("pageerror", lambda e: errs.append(str(e)))
        try:
            await page.goto(URL)
            frame_el=page.locator('iframe[title="Project preview"]')
            await expect(frame_el).to_be_visible(timeout=30000)
            fl=page.frame_locator('iframe[title="Project preview"]')
            await expect(fl.locator("body")).to_be_visible()
            btn=page.get_by_role("button", name="Select an element to edit", exact=True).filter(visible=True)
            await btn.click()
            await expect(fl.locator("html")).to_have_css("cursor","crosshair")
            print("check 1 ok: workspace page turns the inspector on")
            fr=[f for f in page.frames if f.parent_frame==page.main_frame and f.url.startswith("about:srcdoc")][0]
            src=await fr.evaluate("document.documentElement.outerHTML.includes('e.origin!==\"http://localhost:8080\"')")
            print("check 2 frame script pins the workspace address:", src)
            await btn.click()
            await expect(fl.locator("html")).not_to_have_css("cursor","crosshair")
            print("check 3 ok: inspector turns off again")
            print("page errors:", errs[:3])
        except Exception:
            print("FAILED at", page.url); print((await page.locator("body").aria_snapshot())[:3000]); raise
        finally:
            await b.close()
asyncio.run(main())
