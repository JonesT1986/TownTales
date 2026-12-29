"""Upload form asks whose a photo is, and only an owner's yes marks it OK for the book. Also the review screen labels.
Needs: node test/server.js 3000. Run: python3 test/browser/photo_rights.py"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from send_fail import PIC, CORS
from playwright.async_api import async_playwright
ID = '11111111-1111-1111-1111-111111111111'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); sent = []; errs = []; last = {}; state = {'ok': False}
        live = [dict(id=ID, town='wapella-sk', town_name='Wapella', title='Main Street 1908', contributor='Shannon', contact_email='s@example.com', source='', source_url='https://www.facebook.com/x', image_url='https://x.test/a.jpg', owner_rights=None, book_ok=False)]
        wait = [dict(id='2', town='wapella-sk', kind='photo', origin='community', status='pending', title='Found one', body='', owner_rights='found', book_ok=False, source='1980 book', created_at='2026-12-29T00:00:00Z', image_url=''),
                dict(id='3', town='wapella-sk', kind='photo', origin='community', status='pending', title='Mine', body='', owner_rights='own', book_ok=True, source='', created_at='2026-12-29T00:00:00Z', image_url=''),
                dict(id='4', town='wapella-sk', kind='story', origin='community', status='pending', title='A story', body='x', owner_rights=None, book_ok=False, source='', created_at='2026-12-29T00:00:00Z', image_url='')]
        def fn(u, body):
            if u.endswith('/api/queue'): return {'items': wait}
            if u.endswith('/api/settings'): return {'settings': {}}
            a = body.get('action')
            if a == 'book-rights': return {'items': live}
            if a == 'book-rights-set': sent.append(body); return {'item': {'id': body['id'], 'book_ok': body['ok'], 'owner_rights': 'permission'}}
            return {'rows': [], 'photos': [], 'total': 0, 'items': [], 'reports': []}
        base = make_route(fn); posts = []
        async def route(r):
            u, m = r.request.url, r.request.method
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            if m == 'POST' and u.endswith('/rest/v1/items'): posts.append(json.loads(r.request.post_data)); return await r.fulfill(status=201, headers=CORS, body='')
            if m == 'GET' and u.endswith('select=book_ok'): return await r.fulfill(status=200, headers=CORS, content_type='application/json', body=json.dumps([{'book_ok': state['ok']}]))
            if '/storage/' in u: return await r.fulfill(status=200, headers=CORS, content_type='application/json', body='{}')
            try: return await base(r)
            except Exception: return
        await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        async def start(kind='photo', pic=True):
            await pg.goto(BASE + '/wapella-sk#upload'); await pg.reload(); await pg.wait_for_selector('#u-go'); await pg.wait_for_timeout(700)
            await pg.check(f'[name=kind1][value={kind}]', force=True)
            if pic: await pg.evaluate(PIC, '#file1'); await pg.wait_for_selector('[data-prev] img')
            await pg.fill('#title1', 'Test'); await pg.fill('#u-email', 'a@example.com'); await pg.check('[data-form=upload] [name=rights]')
        vis = lambda s: pg.locator(s).is_visible()
        async def err(): await pg.click('#u-go'); await pg.wait_for_timeout(150); return await pg.text_content('#u-err')
        async def ok(): await pg.click('#u-go'); await pg.wait_for_selector('text=Got it. Thank you'); last['t'] = await pg.text_content('#u-done, main'); await pg.wait_for_selector('#tt-ok-pop'); last['p'] = await pg.text_content('#tt-ok-pop'); return posts.pop()
        def t(name, v): print('PASS' if v else 'FAIL', name, flush=True); assert v, name
        await start(); t('asked for a photo', await vis('[data-ownbox]') and not await vis('[data-bookbox]'))
        await pg.locator('[data-ownbox]').scroll_into_view_if_needed(); t('cannot skip it', 'whose it is' in await err() and not posts)
        await pg.check('[name=own1][value=own]'); t('owner is offered the book', await vis('[data-bookbox]')); t('told it will not print unless ticked', "won't be printed" in await pg.text_content('[data-printnote]') and await vis('[data-printnote]')); await pg.evaluate("document.querySelector('[data-ownbox]').scrollIntoView({block:'center'})"); await pg.screenshot(path='/tmp/r1.png')
        x = await ok(); t('own, book not ticked', x['owner_rights'] == 'own' and x['book_ok'] is False); t('thank-you and pop-up say not for the book', 'Not for the printed book' in last['t'] and 'Not for the printed book' in last['p'])
        await start(); await pg.check('[name=own1][value=permission]'); await pg.check('[name=book1]'); t('no warning once ticked', not await vis('[data-printnote]')); x = await ok(); t('permission + book', x['owner_rights'] == 'permission' and x['book_ok'] is True and 'Not for the printed book' not in last['t'] + last['p'])
        await start(); await pg.check('[name=own1][value=own]'); await pg.check('[name=book1]'); await pg.check('[name=own1][value=found]')
        t('found: no book box, asks where', not await vis('[data-bookbox]') and 'Where did you find it?' in await pg.text_content('[data-source-l]'))
        t('found: told we cannot print it', "can't print this" in await pg.text_content('[data-printnote]')); await pg.evaluate("document.querySelector('[data-ownbox]').scrollIntoView({block:'center'})"); await pg.screenshot(path='/tmp/r2.png'); t('where is needed', 'where you found it' in await err() and not posts)
        await pg.fill('#source1', '1980 town book'); x = await ok(); t('changing to found drops the book yes', x['owner_rights'] == 'found' and x['book_ok'] is False); await pg.screenshot(path='/tmp/r4.png')
        await start(); await pg.check('[name=own1][value=unsure]'); x = await ok(); t('not sure still goes through', x['owner_rights'] == 'unsure' and x['book_ok'] is False)
        await start('story', False); t('a plain story is not asked', not await vis('[data-ownbox]')); await pg.fill('#body1', 'A long enough memory of the old town.'); x = await ok(); t('story sends no answer', 'owner_rights' not in x and 'printed book' not in last['t'])
        await start('story'); t('a story with a photo is asked', await vis('[data-ownbox]')); await pg.click('text=Remove this photo'); t('removing the photo drops the question', not await vis('[data-ownbox]'))
        for yes, say in ((False, 'Not approved for printing.'), (True, "Approved for the town's history book.")):
            state['ok'] = yes; await pg.goto(BASE + '/radville-sk#t-radville-sk/archive'); await pg.reload(); await pg.wait_for_selector('#a-list a.acard')
            await pg.evaluate("location.hash = '#i-' + TTapp.S.items.find(i => i.title === 'Old photo test').id"); await pg.wait_for_selector('[data-print]')
            t('photo page: ' + say, say in await pg.text_content('[data-print]')); await pg.wait_for_timeout(300)
            if not yes: await pg.locator('[data-print]').scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/r5.png')
        await pg.goto(BASE + '/'); await pg.evaluate("sessionStorage.setItem('tt-admin','k')"); await pg.goto(BASE + '/#admin'); await pg.reload(); await pg.wait_for_timeout(1200)
        await pg.click('[data-act=tab][data-t=queue]'); await pg.wait_for_selector('#tt-rights .qitem'); await pg.wait_for_timeout(500)
        q = await pg.locator('.qitem').all_text_contents(); g = lambda s: next(x for x in q if s in x)
        t('review labels', 'Book: ask first' in g('Found one') and 'OK for the book' in g('Mine') and 'Whose' not in g('A story'))
        t('older photo says ask first', 'Ask first' in g('Main Street 1908') and 'Not asked' in g('Main Street 1908'))
        await pg.locator('#tt-rights').scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/r3.png')
        await pg.click('[data-hub=br-set]'); await pg.wait_for_selector('#tt-rights >> text=OK for the book'); t('owner said yes is saved', sent == [{'action': 'book-rights-set', 'id': ID, 'ok': True}])
        t('no page errors', not errs) if not errs else print(errs)
        t('fits a phone', await pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')); await b.close()
if __name__ == '__main__': asyncio.run(main())
