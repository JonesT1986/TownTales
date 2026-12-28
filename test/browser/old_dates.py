"""Town timeline with very old dates: they come first, under one plain "Before 1000" heading.
Needs: node test/server.js 3000. Run: python3 test/browser/old_dates.py [shots folder]"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
ROWS = [(1905, '1905'), (-8700, 'c. 10,700 years ago'), (200, '200-1300'), (0, 'Before contact'), (-1445, 'c. 1445 BC'), (1000, 'About 1000'), (1912, '1912'), (2021, '2021')]
TL = [dict(id=f'00000000-0000-4000-8000-{n:012d}', town='whitewood-sk', year=y, label=l, title=f'Entry {l}', body='Test.', cat='Events', tier='documented', item_ids=[], cite='', sort=n) for n, (y, l) in enumerate(ROWS)]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); base = make_route(); errs = []
        async def route(r):
            if '/rest/v1/timeline' in r.request.url:
                return await r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(TL))
            try: return await base(r)
            except Exception: return
        await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/whitewood-sk'); await pg.wait_for_selector('#tl-list .stop h2')
        want = ['Before 1000', '1000s', '1900s', '1910s', '2020s']
        assert await pg.locator('#tl-list .stop h2').all_inner_texts() == want, await pg.locator('#tl-list .stop h2').all_inner_texts()
        assert await pg.locator('[data-act=jumpdec]').all_inner_texts() == want
        first = await pg.locator('#dec-0 .stub span').all_inner_texts()
        assert [x.lower() for x in first] == ['c. 10,700 years ago', 'c. 1445 bc', 'before contact', '200-1300'], first
        await pg.locator('[data-act=jumpdec]').first.click(); assert not errs, errs
        if SHOTS: await pg.wait_for_timeout(900); await pg.screenshot(path=f'{SHOTS}/old_dates.png')
        print('PASS old dates first, plain heading'); await c.unroute_all(behavior='ignoreErrors'); await b.close()
asyncio.run(main())
