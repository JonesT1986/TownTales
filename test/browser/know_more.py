# "Know more about this?" on archive items and clippings, signed out, at phone width.
import sys, asyncio, json
from playwright.async_api import async_playwright
from common import BASE, make_route
ITEM='568f3cdc-c042-4c15-a5b5-275cc5f7a05a'; ADD='568f3cdc-c042-4c15-a5b5-275cc5f7a0ad'
CLIP={'id':'11111111-2222-4333-8444-555555555555','image_url':'/favicon.svg','paper_name':'Whitewood Herald','date_label':'June 1952','headline':'Flood closes bridge','submitter_name':'','description':'','transcription':'The bridge is closed.','transcription_status':'checked','created_at':'2026-12-01T00:00:00Z'}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w in (390, 1200):
            ctx = await b.new_context(viewport={'width': w, 'height': 844}); await ctx.route('**/*', make_route()); sent=[]
            async def clips(r): await r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps([] if 'item_id=not' in r.request.url else [CLIP]))
            await ctx.route('**/rest/v1/clippings*', clips)
            pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('request', lambda r: sent.append(r.post_data) if r.method=='POST' and '/rest/v1/items' in r.url else None)
            await pg.goto(f'{BASE}/whitewood-sk/archive#i-{ITEM}'); await pg.wait_for_selector('.tt-know')
            assert await pg.locator('.tt-know').count()==1
            assert 'two horses' in await pg.locator('.tt-added').inner_text() and 'Ann Reid' in await pg.locator('.tt-added').inner_text()
            assert await pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
            await pg.screenshot(path=f'/tmp/km-item-{w}.png', full_page=True)
            await pg.click('.tt-know a.btn'); await pg.wait_for_selector('.tt-adding')
            assert await pg.input_value('#title1')=='More about: First Agricultural Fair'
            assert await pg.input_value('#u-town')=='whitewood-sk' and await pg.input_value('#when1')!=''
            assert await pg.locator('#url1').is_visible() and await pg.locator('#file1').count()==1 and await pg.locator('#body1').is_visible()
            await pg.screenshot(path=f'/tmp/km-form-{w}.png')
            await pg.fill('#body1', 'My aunt baked forty pies for the very first fair.' if w==390 else ''); await pg.fill('#url1','www.example.com/fair'); await pg.fill('#u-email','ann@example.com'); await pg.check('[name=rights]')
            await pg.click('#u-go'); await pg.wait_for_timeout(1500)
            assert sent, await pg.locator('#u-err').inner_text()
            row=json.loads(sent[0]); row=row[0] if isinstance(row,list) else row
            assert row['title']=='More about: First Agricultural Fair' and 'example.com/fair' in row['source_url'] and row['town']=='whitewood-sk', row
            assert (row['kind']=='story' and 'aunt' in row['body']) if w==390 else row['kind']=='link', row
            # the addition links back, and adding to it stays on the first item
            await pg.goto(f'{BASE}/whitewood-sk#i-{ADD}'); await pg.reload(); await pg.wait_for_selector('.tt-adds-to a')
            assert await pg.get_attribute('.tt-adds-to a','href')=='#i-'+ITEM
            assert await pg.get_attribute('.tt-know a.btn','data-title')=='First Agricultural Fair'
            # newspaper clipping
            await pg.goto(f'{BASE}/whitewood-sk#t-whitewood-sk/archive'); await pg.reload(); await pg.click('.cl-card'); await pg.wait_for_selector('#tt-cl-dlg .tt-know a.btn')
            await pg.screenshot(path=f'/tmp/km-clip-{w}.png')
            await pg.click('#tt-cl-dlg .tt-know a.btn'); await pg.wait_for_selector('.tt-adding')
            assert await pg.input_value('#title1')=='More about: Flood closes bridge' and await pg.input_value('#when1')=='June 1952' and not await pg.locator('#tt-cl-dlg').is_visible()
            assert not errs, errs; print(w,'ok'); await ctx.close()
        await b.close()
asyncio.run(main())
