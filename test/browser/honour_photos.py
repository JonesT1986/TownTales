"""Honour Page order form: 5 photos, a dropped connection carries on where it stopped, video is links only; admin saves every photo.
Needs: node test/server.js 3000 with HONOUR_PAYMENT_LINK and STRIPE_SECRET_KEY=rk_test_abc set. Run: python3 test/browser/honour_photos.py [shots folder]"""
import asyncio, base64, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
S = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); base = make_route(); up = []; sent = []; paid = []; st = {'fail': 3}; errs = []
        async def route(r):
            u, m = r.request.url, r.request.method
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            if '/storage/v1/object/honour/' in u:
                if len(up) == st['fail']: st['fail'] = -1; return await r.fulfill(status=500, headers=CORS, body='x')
                up.append(u); return await r.fulfill(status=200, headers=CORS, body='{}')
            if '/rpc/submit_honour' in u: sent.append(json.loads(r.request.post_data)); return await r.fulfill(status=200, headers=CORS, content_type='application/json', body='{"ok":true,"id":"hp_1"}')
            if '/honour/checkout' in u: paid.append(json.loads(r.request.post_data)); return await r.fulfill(status=502 if len(paid) == 1 else 200, content_type='application/json', body='{"error":"unavailable"}' if len(paid) == 1 else '{"url":"https://checkout.stripe.com/c/x"}')
            if 'checkout.stripe.com' in u: return await r.fulfill(status=200, body='stripe')
            return await base(r)
        await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/wapella-sk/remembrance/wap-0005'); offer = await pg.inner_text('#honour'); assert 'Up to 5 photos' in offer and '$9.99, one time' in offer and '$29' not in offer and 'Links to up to 3 YouTube or Vimeo videos' in offer, offer
        await pg.locator('#honour').scroll_into_view_if_needed()
        if S: await pg.screenshot(path=f'{S}/hon1.png')
        await pg.goto(BASE + '/wapella-sk/remembrance/wap-0005/honour'); await pg.wait_for_selector('#hn-files'); await pg.wait_for_timeout(500)
        assert not await pg.locator('input[type=file][accept*=video]').count() and 'Video links' in await pg.inner_text('.hn-form')
        await pg.set_input_files('#hn-files', [{'name': f'{i}.png', 'mimeType': 'image/png', 'buffer': PNG} for i in range(8)])
        assert await pg.locator('.hn-pic').count() == 5 and "The last 3 weren't added" in await pg.inner_text('#hn-err')
        await pg.fill('#hn-cap-4', 'Last one'); await pg.fill('#hn-name', 'Bea'); await pg.fill('#hn-email', 'b@x.ca'); await pg.check('[name=ok]')
        await pg.click('.hn-form button[type=submit]'); await pg.wait_for_function("document.querySelector('#hn-err').textContent.includes('try again')"); assert len(up) == 3 and not sent
        await pg.click('.hn-form button[type=submit]'); await pg.wait_for_function("document.querySelector('#hn-err').textContent.includes(\"haven't been charged\")"); assert len(sent) == 1
        await pg.click('.hn-form button[type=submit]'); await pg.wait_for_url('**checkout.stripe.com**'); assert len(sent) == 1 and paid[1] == {'id': 'hp_1', 'email': 'b@x.ca', 'back': '/wapella-sk/remembrance/wap-0005/honour'}, paid; assert len(up) == 5, len(up)
        ph = sent[0]['p_photos']; assert len(ph) == 5 and ph[4]['caption'] == 'Last one' and len({x['url'] for x in ph}) == 5
        # a finished page: one cover photo, tap to see the rest
        await pg.goto(BASE + '/honour-example'); await pg.wait_for_selector('.hn-photos img'); assert await pg.locator('.hn-photos img:visible').count() == 1
        if S: await pg.locator('.hn-photos').scroll_into_view_if_needed(); await pg.screenshot(path=f'{S}/hon2.png')
        n = await pg.locator('.hn-photos img').count(); assert n > 1; await pg.click('.hn-rest summary'); assert f'Photo 1 of {n}' in await pg.inner_text('.ttv-n'); await pg.click('.ttv-f'); await pg.wait_for_timeout(300)
        if S: await pg.screenshot(path=f'{S}/hon3.png')
        await pg.keyboard.press('Escape'); await pg.click('.hn-photos > figure img'); assert await pg.is_visible('.ttv'); await pg.click('.ttv-x')
        assert not errs, errs; await b.close(); print('honour photos: all checks passed')
asyncio.run(main())
