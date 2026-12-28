"""Working down a family tree: start with an ancestor, then their children, then grandchildren, one family at a time.
Needs: node test/server.js 3000, and SBJS=path to supabase-js umd file. Run: SBJS=/path/supabase.js python3 test/browser/tree_down.py [shots folder]"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
tree = {'id': 't1', 'slug': 'the-hendersons-1', 'title': 'The Henderson family', 'surname': 'Henderson', 'intro': '', 'owner_name': 'Ann', 'status': 'published', 'mine': True, 'towns': [], 'people': [], 'unions': [], 'root': None, 'pos': {}}
room = {'used': 0, 'limit': 10}
gallery = []
removed = []
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); base = make_route()
        async def route(r):
            u, m = r.request.url, r.request.method
            js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
            if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            if '/functions/v1/login-code' in u: return await js({'ok': True})
            if '/auth/v1/verify' in u: return await js({'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 3600, 'refresh_token': 'r', 'user': USER})
            if '/auth/v1/' in u: return await js(USER)
            if '/rest/v1/' in u and m in ('POST', 'PATCH') and '/rpc/' not in u:
                t = u.split('/rest/v1/')[1].split('?')[0]; body = json.loads(r.request.post_data)
                if t == 'family_people' and m == 'POST':
                    ids = [x['id'] for x in tree['people']]
                    assert all(body.get(k) is None or body[k] in ids for k in ('parent1', 'parent2')), ('parent not saved yet', body)
                    row = dict(body, id=f"p{len(ids)}"); tree['people'].append(row); return await js({'id': row['id']}, 201)
                if t == 'family_people': [x.update(body) for x in tree['people'] if 'id=eq.' + x['id'] in u.split('&')[-1] or u.endswith('id=eq.' + x['id'])]
                if t == 'family_unions': tree['unions'].append(dict(body, id=f"u{len(tree['unions'])}"))
                if t == 'family_trees': tree.update({k: v for k, v in body.items() if k in ('root', 'title')})
                return await js({'id': 't1', 'slug': tree['slug']}, 201 if m == 'POST' else 200)
            if 'rpc/family_get' in u: return await js(tree)
            if '/ph/' in u: return await r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#%s"/><circle cx="400" cy="260" r="120" fill="#eadfc4"/></svg>' % ('7a5a3c' if 'cover' in u else '4f7d34'))
            if '/storage/v1/object/family' in u and m == 'DELETE': removed.extend(json.loads(r.request.post_data)['prefixes']); return await js([])
            if '/rest/v1/family_trees' in u and m == 'DELETE': return await js([{'id': 't1'}])
            if 'family_photos_get' in u: return await js(gallery)
            if 'family_photo_room' in u: return await js(room)
            if '/rpc/' in u and 'family' in u: return await js([])
            return await base(r)
        await c.route('**/*', route)
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: errs.append('dialog ' + d.message))
        shot = lambda n: pg.screenshot(path=f'{SHOTS}/{n}.png') if SHOTS else asyncio.sleep(0)
        who = lambda n: next(x for x in tree['people'] if x['given'] == n)
        await pg.goto(BASE + '/#fam-new'); await pg.wait_for_selector('#fs-g')
        await pg.fill('#fs-g', 'Ann'); await pg.wait_for_timeout(250)
        await pg.click('[data-way=down]'); await pg.wait_for_function("document.querySelector('[data-way=down]').getAttribute('aria-pressed')==='true'")
        assert await pg.input_value('#fs-g') == '' and not await pg.is_visible('#fs-g0') and 'oldest relative' in (await pg.inner_text('[data-seat=""]')).lower()
        assert await pg.is_checked('[data-seat=""] [data-f=gone]')
        await pg.click('[data-way=up]'); await pg.wait_for_function("document.querySelector('#fs-g').value==='Ann'"); assert await pg.is_visible('#fs-g0'), 'your own names are kept'
        await pg.click('[data-way=down]'); await pg.wait_for_function("document.querySelector('#fs-g').value===''")
        await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fs-savebox button[type=submit]'); assert 'oldest relative' in await pg.inner_text('#fs-err')
        await pg.fill('#fs-g', 'Walter'); await pg.fill('#fs-s', 'Henderson'); await pg.wait_for_timeout(300)
        assert await pg.locator('[data-side=sib]').count() == 0
        await pg.click('[data-side=partner]'); await pg.fill('#fx-g0', 'Edna'); await pg.check('[data-x="0"] [data-f=gone]')
        await pg.click('[data-side=child]'); await pg.fill('#fx-g1', 'Bill'); assert 'Their son or daughter' in await pg.inner_text('[data-x="1"]')
        await pg.wait_for_timeout(300); assert await pg.evaluate('document.documentElement.scrollWidth') == 390
        await pg.evaluate('scrollTo(0,0)'); await pg.locator('#fs-way').scroll_into_view_if_needed(); await shot('down1')
        await pg.reload(); await pg.wait_for_selector('#fx-g1'); assert await pg.input_value('#fs-g') == 'Walter', 'kept after a reload'
        await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fs-savebox button[type=submit]'); await pg.wait_for_selector('#fc-code'); await pg.fill('#fc-code', '123456'); await pg.click('#fs-savebox button[type=submit]')
        await pg.wait_for_selector('#fd'); walter, edna, bill = who('Walter'), who('Edna'), who('Bill')
        assert walter['living'] is False and bill['living'] is True and (bill['parent1'], bill['parent2']) == (walter['id'], edna['id']) and tree['root'] == walter['id'] and len(tree['people']) == 3
        await pg.evaluate("document.getElementById('tt-ok-pop')?.remove()"); assert "Walter Henderson's family" in await pg.inner_text('#fd'); await pg.wait_for_timeout(200); await shot('down2')
        # another child, then down to Bill, his wife and two children
        async def add(rel, name, again=False):
            await pg.click(f'#fd [data-dadd={rel}]'); await pg.wait_for_selector('#fp-given'); await pg.fill('#fp-given', name); await pg.click('#fp-again' if again else '#fp button[type=submit]:not(#fp-again)')
        await add('child', 'Fred'); await pg.wait_for_function("document.querySelector('#fd')?.innerText.includes('Fred')"); assert who('Fred')['parent2'] == edna['id']
        await pg.click(f'#fd [data-to="{bill["id"]}"]'); assert "Bill Henderson's family" in await pg.inner_text('#fd') and 'Back to Walter' in await pg.inner_text('#fd')
        await add('spouse', 'Mary'); await pg.wait_for_function("document.querySelector('#fd')?.innerText.includes('With Mary')"); assert tree['unions'][-1]['a'] == bill['id']
        await add('child', 'Tom', again=True); await pg.wait_for_function("document.querySelector('#fp-given')?.value===''"); await pg.fill('#fp-given', 'Ann'); await pg.click('#fp button[type=submit]:not(#fp-again)')
        await pg.wait_for_function("document.querySelector('#fd')?.innerText.includes('Ann')"); assert "Bill Henderson's family" in await pg.inner_text('#fd'), 'back to the same family after adding'
        for n in ('Tom', 'Ann'): assert (who(n)['parent1'], who(n)['parent2']) == (bill['id'], who('Mary')['id']), n
        await shot('down3'); await pg.click('#fd [data-dadd=child]'); await pg.click('#fp-cancel'); assert await pg.is_visible('#fd'), 'cancel goes back a step'
        await pg.click(f'#fd [data-to="{walter["id"]}"]'); assert '(2 children)' in await pg.inner_text('#fd'); await pg.click('#fd-done'); assert not await pg.locator('#fd').count()
        # the button beside the tree, and the one on a person
        await pg.locator('[data-down]').scroll_into_view_if_needed(); await pg.tap('[data-down]'); tops = await pg.locator('#fd .fm-grid').first.inner_text(); assert 'Walter' in tops and 'Bill' not in tops and 'Mary' not in tops, tops
        await shot('down4'); await pg.click('#fd-close'); g = pg.locator(f'#ft-area [data-pid="{bill["id"]}"]'); await g.scroll_into_view_if_needed(); await g.tap(); await pg.click('#fm-down'); assert "Bill Henderson's family" in await pg.inner_text('#fd'); await pg.click('#fd-done')
        drawn = await pg.evaluate("document.querySelectorAll('#ft-area [data-pid]').length"); assert drawn == len(tree['people']) == 7, drawn
        await pg.set_viewport_size({'width': 1300, 'height': 1000}); await pg.reload(); await pg.wait_for_selector('#ft-area [data-pid]'); await pg.click('[data-zoom=fit]'); await pg.locator('#ft-area').scroll_into_view_if_needed(); await pg.wait_for_timeout(400); await shot('down5')
        # deleting the tree takes its picture files too
        bill['photo_url'] = 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/family/' + USER['id'] + '/a.jpg'
        await pg.reload(); await pg.wait_for_selector('#fe-del-top'); await pg.click('#fe-del-top'); await pg.click('#fe-del-yes'); await pg.wait_for_function("location.hash==='#families'"); assert removed == [USER['id'] + '/a.jpg'], removed
        assert not errs, errs
        await b.close(); print('working down a family tree: all checks passed')
asyncio.run(main())
