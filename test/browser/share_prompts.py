"""Town page: the photo box near the top, the small one after the timeline, the Main Street ask, "Know more about this?".
Needs: node test/server.js 3000. Run: python3 test/browser/share_prompts.py [shots folder]"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        for width in (390, 1280):
            for has_main in (False, True):
                c = await b.new_context(viewport={'width': width, 'height': 844}); base = make_route(); errs = []
                async def route(r):
                    if 'rpc/book_progress' in r.request.url:
                        await asyncio.sleep(.6)
                        return await r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body='{"name":"Whitewood","photos":2,"mainStreet":%s,"levels":[{"have":20,"pages":64,"photos":10,"met":false}]}' % ('"https://x.ca/a.jpg"' if has_main else 'null'))
                    try: return await base(r)
                    except Exception: return
                await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(BASE + '/whitewood-sk'); await pg.wait_for_selector('.tt-ask-sm'); await pg.wait_for_selector('#tt-goal:not([hidden])'); await pg.wait_for_timeout(400)
                order = await pg.evaluate("[...document.querySelectorAll('#view > section')].map(s => s.id || s.className)")
                i = lambda t: next(n for n, x in enumerate(order) if t in x)
                assert i('feature') < i('tx-search') < i('tt-ask') < i('tt-goal') < i('history') < i('tt-ask-sm'), order
                assert await pg.locator('.tt-ask').count() == 2
                assert 'Have an old photo of Whitewood? Add it here' in await pg.locator('.tt-ask').first.inner_text()
                assert await pg.is_visible('[data-tt-mainst]') == (not has_main)
                assert await pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scrolling'
                box = await pg.locator('.tt-ask .btn').first.bounding_box(); assert box['height'] >= 44, box
                if SHOTS and not has_main: await pg.screenshot(path=f'{SHOTS}/ask{width}.png'); await pg.locator('.tt-ask').first.screenshot(path=f'{SHOTS}/askbox{width}.png'); await pg.locator('.tt-ask-sm').screenshot(path=f'{SHOTS}/asksm{width}.png')
                t = pg.locator('article.tick').first; await t.locator('summary').click(); await pg.wait_for_timeout(300)
                assert 'Know more about this?' in await t.locator('.tt-addto').inner_text()
                if SHOTS and not has_main: await t.locator('.tt-addto').screenshot(path=f'{SHOTS}/addto{width}.png')
                await t.locator('.tt-addto a').click(); await pg.wait_for_selector('#u-go'); assert await pg.input_value('#u-town') == 'whitewood-sk'
                await pg.goto(BASE + '/whitewood-sk'); await pg.reload(); await pg.wait_for_selector('.tt-ask a'); await pg.locator('.tt-ask a').first.click()
                await pg.wait_for_selector('#u-go'); assert await pg.input_value('#u-town') == 'whitewood-sk' and await pg.is_checked('input[name=kind1][value=photo]')
                assert not errs, errs; print('PASS', width, 'has Main Street photo' if has_main else 'no Main Street photo', flush=True)
                await c.unroute_all(behavior='ignoreErrors'); await c.close()
        await b.close()
asyncio.run(main())
