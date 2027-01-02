# "New" markers: only for what people shared, gone once looked at, and never for research. Signed out.
import asyncio, json, datetime
from playwright.async_api import async_playwright
from common import BASE, make_route
ADD='568f3cdc-c042-4c15-a5b5-275cc5f7a0ad'; OLD='568f3cdc-c042-4c15-a5b5-275cc5f7a05a'
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for w in (390, 1200):
            ctx = await b.new_context(viewport={'width': w, 'height': 900}); await ctx.route('**/*', make_route())
            async def items(r):
                resp = await ctx.request.get(BASE+'/__db?u='+__import__('urllib.parse').parse.quote(r.request.url, safe='')); rows = await resp.json()
                for x in rows if isinstance(rows, list) else []:
                    if x.get('id') in (ADD, OLD): x['created_at'] = now     # the research item is just as recent
                await r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin':'*'}, body=json.dumps(rows))
            await ctx.route('**/rest/v1/items*', items)
            async def fresh(r): await r.fulfill(status=200, content_type='application/json', body=json.dumps([{'id':ADD,'town':'whitewood-sk','title':'More about: First Agricultural Fair','at':now}]))
            await ctx.route('**/api/extra?kind=fresh', fresh)
            pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(BASE+'/#towns'); await pg.wait_for_timeout(2000)
            cards = await pg.evaluate("[...document.querySelectorAll('a.towncard')].filter(a=>a.querySelector('.tt-new')).map(a=>a.getAttribute('href'))")
            print('cards', cards); assert set(cards) <= {'#t-whitewood-sk'}
            await pg.goto(BASE+'/whitewood-sk/archive'); await pg.wait_for_selector('.tt-newbar'); await pg.wait_for_selector('#a-list .acard')
            await pg.screenshot(path=f'/tmp/wn-{w}.png')
            tagged = await pg.evaluate("[...document.querySelectorAll('#a-list a.acard')].filter(a=>a.querySelector('.tt-new')).map(a=>a.getAttribute('href'))")
            assert tagged==['#i-'+ADD], tagged
            assert await pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
            await pg.click('.tt-newbar a'); await pg.wait_for_selector('.tt-adds-to')
            await pg.goto(BASE+'/whitewood-sk/archive'); await pg.reload(); await pg.wait_for_selector('#a-list .acard'); await pg.wait_for_timeout(1500)
            assert await pg.locator('#view .tt-new').count()==0, 'still marked after looking'
            assert not errs, errs; print(w,'ok'); await ctx.close()
        await b.close()
asyncio.run(main())
