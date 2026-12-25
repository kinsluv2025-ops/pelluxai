# Run after lovable auth-session --json --self; touches only projects created by this check.
import asyncio, re, json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

ROOT=Path(__file__).resolve().parents[2]
ENV={m[1]:m[2].strip().strip('"') for m in re.finditer(r'^([A-Z_]+)=(.*)$',(ROOT/'.env').read_text(),re.M)}
SHOTS=Path('/tmp/browser/duplicate-integrations/screenshots'); SHOTS.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
created=[]

async def api(page, path, method='GET', body=None, authenticated=True):
    result=await page.evaluate('''async ({url,key,path,method,body,authenticated}) => {
      const storageKey=Object.keys(localStorage).find(k=>k.startsWith('sb-')&&k.endsWith('-auth-token'));
      const session=storageKey ? JSON.parse(localStorage.getItem(storageKey)) : null;
      const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
      if(authenticated) headers.Authorization='Bearer '+session.access_token;
      const r=await fetch(url+'/rest/v1/'+path,{method,headers,...(body!==null?{body:JSON.stringify(body)}:{})});
      return {status:r.status, text:await r.text()};
    }''',{'url':ENV['VITE_SUPABASE_URL'],'key':ENV['VITE_SUPABASE_PUBLISHABLE_KEY'],'path':path,'method':method,'body':body,'authenticated':authenticated})
    if result['status']>=400: return result
    return {'status':result['status'],'data':json.loads(result['text']) if result['text'] else None}

async def main():
  async with async_playwright() as p:
    browser=await p.chromium.launch(headless=True)
    context=await signed_in_context(browser,viewport={'width':390,'height':626})
    page=await context.new_page(); errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:m.type=='error' and print('CONSOLE ERROR:',m.text[:160]))
    try:
      await page.goto('http://localhost:8080/build',wait_until='domcontentloaded')
      await expect(page.get_by_label('Or start empty')).to_be_visible()
      await page.get_by_label('Or start empty').fill('Duplicate integrations verification')
      await page.get_by_role('button',name='Create empty project',exact=True).click()
      await expect(page.get_by_role('button',name='Project settings',exact=True).filter(has_text='Duplicate integrations verification')).to_be_visible()
      src=page.url.split('/build/')[1].split('?')[0]; created.append(src)
      info=await api(page,'projects?id=eq.'+src+'&select=user_id'); assert info['status']==200
      uid=info['data'][0]['user_id']
      fixture={'.env.production':'VITE_SUPABASE_URL="https://sample.supabase.co"\nVITE_SUPABASE_ANON_KEY=sample-public-key\nAPP_TITLE=My app\nAPI_URL=https://api.example.test',
      'src/connection-fixture.ts':'export const apiKey="sample-private-token"; export const title="My app";',
      'src/request-fixture.ts':'export const request = () => fetch("https://api.example.test/v1", { headers: { authorization: "sample-private-token" } });',
      'src/positional-fixture.ts':'export const clientArgs = ["https://sample.supabase.co", "sb_publishable_sample"];'}
      result=await api(page,'project_files','POST',[{'project_id':src,'user_id':uid,'path':path,'content':content} for path,content in fixture.items()]); assert result['status']==201, result
      r=await api(page,'project_files?project_id=eq.'+src+'&path=eq.package.json&select=content'); original_package=r['data'][0]['content']
      # Test the exact transformation callable by the owner, without extra privileges.
      cases=[('.env.production',fixture['.env.production'],[], 'VITE_SUPABASE_URL=https://not-connected.invalid\nVITE_SUPABASE_ANON_KEY=not-connected\nAPP_TITLE=My app\nAPI_URL=https://not-connected.invalid'),
        ('src/client.ts','const client = createClient("https://sample.supabase.co", "sb_publishable_sample");',[],'const client = createClient("https://not-connected.invalid", "not-connected");'),
        ('src/config.ts','const apiKey = "abc"; const serviceUrl = "https://api.example.test"; const title = "My app";',[],'const apiKey = "not-connected"; const serviceUrl = "https://not-connected.invalid"; const title = "My app";'),
        ('src/api.ts',fixture['src/request-fixture.ts'],['https://api.example.test','sample-private-token'],'export const request = () => fetch("https://not-connected.invalid/v1", { headers: { authorization: "not-connected" } });'),
        ('src/App.tsx','const image = "https://images.example.test/photo.png"; const title = "My app";',[],'const image = "https://images.example.test/photo.png"; const title = "My app";'),
        ('src/client.ts','const client = createClient("https://sample.supabase.co", "eyJsample.payload.signature");',[],'const client = createClient("https://not-connected.invalid", "not-connected");')]
      for path,content,values,expected in cases:
        r=await api(page,'rpc/disconnect_duplicate_file','POST',{'_path':path,'_content':content,'_values':values}); assert r.get('data')==expected, (path,r)
      for path in ('package.json','nested/package.json','package-lock.json','bun.lock','yarn.lock','pnpm-lock.yaml'):
        dependency='\"@supabase/supabase-js\": \"^2.45.4\"'
        r=await api(page,'rpc/disconnect_duplicate_file','POST',{'_path':path,'_content':dependency,'_values':['^2.45.4']}); assert r.get('data')==dependency,r
      print('twelve actual database transformation cases passed, including dependency preservation')
      # Signed-out callers cannot duplicate, or call transformation helpers.
      r=await api(page,'rpc/duplicate_project_with_integrations','POST',{'_source':src,'_name':'Not allowed','_unconnected_client':'','_disconnect_external':False},False)
      assert r['status'] in (401,403), r
      print('unsigned duplication rejected')
      for width in (390,1280):
        await page.set_viewport_size({'width':width,'height':626 if width==390 else 1800})
        for mode in ('keep','disconnect'):
          await page.goto('http://localhost:8080/build',wait_until='domcontentloaded')
          await page.get_by_placeholder('Search projects').fill('Duplicate integrations verification')
          card=page.locator('div.group').filter(has=page.locator(f'a[href="/build/{src}"]'))
          await expect(card).to_have_count(1)
          await card.get_by_role('button',name='Duplicate project',exact=True).click()
          dialog=page.get_by_role('dialog')
          await expect(dialog.get_by_role('radio',name='Keep external service integrations',exact=True)).to_be_checked()
          name=f'Integration {mode} verification {width}'
          await dialog.get_by_label('Name of the copy').fill(name)
          if mode=='disconnect':
            await dialog.get_by_role('radio',name='Disconnect external service integrations',exact=True).click()
            await expect(dialog.get_by_text('Custom connections assembled in code may need manual removal.',exact=False)).to_be_visible()
          await dialog.screenshot(path=str(SHOTS/f'{width}-{mode}.png'))
          assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
          await dialog.get_by_role('button',name='Duplicate',exact=True).click()
          await expect(page.get_by_text(f'Created "{name}" with 16 files',exact=True)).to_be_visible()
          await page.get_by_placeholder('Search projects').fill(name)
          copycard=page.locator('div.group').filter(has=page.get_by_role('link',name=name,exact=True))
          await expect(copycard).to_have_count(1)
          href=await copycard.get_by_role('link',name=name,exact=True).get_attribute('href'); copyid=href.split('/build/')[1]; created.append(copyid)
          r=await api(page,'project_files?project_id=eq.'+copyid+'&select=path,content'); assert r['status']==200
          files={f['path']:f['content'] for f in r['data']}
          assert files['package.json'] == original_package
          for path,content in fixture.items():
            if mode=='keep': assert files[path]==content,(path,files[path])
            else:
              assert 'sample.supabase.co' not in files[path]
              assert 'sample-public-key' not in files[path]
              assert 'sample-private-token' not in files[path]
              assert 'api.example.test' not in files[path]
              assert 'sb_publishable_sample' not in files[path]
          r=await api(page,'projects?id=eq.'+copyid+'&select=is_published,custom_domain,supabase_url'); assert r['data'][0]=={'is_published':False,'custom_domain':None,'supabase_url':None}
          r=await api(page,'project_files?project_id=eq.'+src+'&select=path,content'); original={f['path']:f['content'] for f in r['data']}
          assert all(original[path]==content for path,content in fixture.items())
          print(width,mode,'copy verified: original unchanged, connection choice respected, unpublished')
      # Both locations use the same choice dialog; check the settings location without copying again.
      await page.goto('http://localhost:8080/build/'+src,wait_until='domcontentloaded')
      await page.get_by_role('button',name='Project settings',exact=True).filter(has_text='Duplicate integrations verification').click()
      await page.get_by_role('button',name='Duplicate project',exact=True).click()
      dialog=page.get_by_role('dialog').filter(has=page.get_by_role('heading',name='Duplicate project',exact=True))
      await expect(dialog.get_by_role('radio',name='Disconnect external service integrations',exact=True)).to_be_visible()
      await dialog.get_by_role('radio',name='Disconnect external service integrations',exact=True).click()
      await expect(dialog.get_by_role('radio',name='Disconnect external service integrations',exact=True)).to_be_checked()
      await dialog.get_by_role('button',name='Cancel',exact=True).click()
      assert not errors, errors
      print('settings choice verified; no page errors')
    except Exception:
      print('FAILED at',page.url); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(SHOTS/'failure.png')); raise
    finally:
      for id in reversed(created):
        r=await api(page,'projects?id=eq.'+id,'DELETE'); assert r['status']<300,r
      print('all created test projects removed')
      await browser.close()
asyncio.run(main())
