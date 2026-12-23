"""Family trees grow in every direction: partner, children, brothers and sisters on the start page, then from anyone on the saved tree.
Needs: node test/server.js 3000, and SBJS=path to supabase-js umd file. Run: SBJS=/path/supabase.js python3 test/browser/tree_sideways.py [shots folder]"""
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
            if 'family_photos_get' in u: return await js(gallery)
            if 'family_photo_room' in u: return await js(room)
            if '/rpc/' in u and 'family' in u: return await js([])
            return await base(r)
        await c.route('**/*', route)
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: errs.append('dialog ' + d.message))
        shot = lambda n: pg.screenshot(path=f'{SHOTS}/{n}.png') if SHOTS else asyncio.sleep(0)
        who = lambda n: next(x for x in tree['people'] if x['given'] == n)
        await pg.goto(BASE + '/#fam-new'); await pg.wait_for_selector('#fs-g')
        assert not await pg.is_visible('#fs-adds')
        await pg.fill('#fs-g', 'Ann'); await pg.fill('#fs-s', 'Henderson'); await pg.wait_for_timeout(300)
        assert await pg.is_visible('[data-side=child]') and not await pg.is_visible('[data-side=sib]')
        await pg.fill('#fs-g0', 'Bill'); await pg.fill('#fs-g1', 'Mary'); await pg.wait_for_timeout(300)
        await pg.click('[data-side=partner]'); await pg.fill('#fx-g0', 'Don'); await pg.fill('#fx-s0', 'Reid'); assert not await pg.is_visible('[data-side=partner]')
        await pg.click('[data-side=child]'); await pg.fill('#fx-g1', 'Amy'); await pg.focus('#fx-s1'); assert await pg.input_value('#fx-s1') == 'Henderson'
        await pg.click('[data-side=child]'); await pg.fill('#fx-g2', 'Oops'); await pg.click('[data-rmx="2"]')
        await pg.click('[data-side=sib]'); await pg.fill('#fx-g2', 'Tom'); await pg.wait_for_timeout(300)
        assert await pg.evaluate('document.documentElement.scrollWidth') == 390
        await pg.locator('#fs-adds').scroll_into_view_if_needed(); await shot('side1'); await pg.locator('#fs-pic').scroll_into_view_if_needed(); await shot('side1b')
        await pg.reload(); await pg.wait_for_selector('#fx-g2'); assert await pg.input_value('#fx-g2') == 'Tom', 'kept after a reload'
        await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fs-savebox button[type=submit]'); await pg.wait_for_selector('#fc-code'); await pg.fill('#fc-code', '123456'); await pg.click('#fs-savebox button[type=submit]')
        await pg.wait_for_function("location.hash==='#fam-edit-the-hendersons-1'"); await pg.wait_for_selector('#ft-area [data-pid]')
        ann, tom, amy, don = who('Ann'), who('Tom'), who('Amy'), who('Don')
        assert (tom['parent1'], tom['parent2']) == (who('Bill')['id'], who('Mary')['id']) == (ann['parent1'], ann['parent2'])
        assert amy['parent1'] == ann['id'] and amy['parent2'] == don['id'] and tree['unions'][0]['a'] == ann['id'] and tree['unions'][0]['b'] == don['id'] and tree['root'] == ann['id']
        await pg.evaluate("document.getElementById('tt-ok-pop')?.remove()")
        async def tap(n): # a real finger tap on the box
            g = pg.locator(f'#ft-area [data-pid="{who(n)["id"]}"]'); await pg.evaluate("document.getElementById('ft-note').innerHTML=''"); await g.scroll_into_view_if_needed(); await g.tap()
        async def add(frm, sel, name, again=False):
            await tap(frm); await pg.wait_for_selector('#fm'); 
            await pg.click('#fm ' + sel); await pg.wait_for_selector('#fp-given'); await pg.fill('#fp-given', name); await pg.click('#fp-again' if again else '#fp button[type=submit]:not(#fp-again)')
            await pg.wait_for_function(f"[...document.querySelectorAll('#ft-area [data-pid]')].some(x=>x.getAttribute('aria-label').startsWith('{name}'))")
        await shot('side2'); await tap('Tom'); await pg.wait_for_selector('#fm'); await shot('side3'); await pg.click('#fm-close')
        await add('Tom', '[data-add=spouse]', 'Kay')                       # sister-in-law
        assert tree['unions'][-1]['a'] == who('Tom')['id']
        await add('Tom', '[data-with="%s"]' % who('Kay')['id'], 'Lee', again=True)   # nephew, then straight on to the next
        await pg.wait_for_selector('#fp-given'); assert await pg.input_value('#fp-given') == ''
        await shot('side4'); await pg.fill('#fp-given', 'Kim'); await pg.click('#fp button[type=submit]:not(#fp-again)'); await pg.wait_for_timeout(500)
        for n in ('Lee', 'Kim'): assert who(n)['parent1'] == who('Tom')['id'] and who(n)['parent2'] == who('Kay')['id'], n
        await add('Bill', '[data-side="0"]', 'Walter'); assert who('Bill')['parent1'] == who('Walter')['id']
        await add('Bill', '[data-add=sibling]', 'Fred'); assert who('Fred')['parent1'] == who('Walter')['id']      # uncle
        await add('Fred', '[data-add=child]', 'Carl'); assert who('Carl')['parent1'] == who('Fred')['id']          # cousin
        await add('Bill', '[data-with=none]', 'Hal'); assert who('Hal')['parent1'] == who('Bill')['id'] and not who('Hal')['parent2']   # half brother
        await add('Don', '[data-side="1"]', 'Edna'); assert who('Edna')['sex'] == 'F'                              # mother-in-law
        await tap('Kay'); await pg.click('#fm [data-add=sibling]'); assert 'First add a parent' in await pg.inner_text('#fp'); await pg.click('#fp-close')
        await tap('Amy'); await pg.click('#fm-edit'); await pg.wait_for_selector('#fp-del'); assert await pg.input_value('#fp-given') == 'Amy'; await pg.click('#fp-close')
        drawn = await pg.evaluate("document.querySelectorAll('#ft-area [data-pid]').length"); assert drawn == len(tree['people']) == 14, drawn
        if SHOTS: await pg.set_viewport_size({'width': 1300, 'height': 1000}); await pg.reload(); await pg.wait_for_selector('#ft-area [data-pid]'); await pg.click('[data-zoom=fit]'); await pg.locator('#ft-area').scroll_into_view_if_needed(); await pg.wait_for_timeout(400); await shot('side5')
        # someone who isn't logged in is told so, and is brought back to the same person after logging in
        tree['mine'] = False; c2 = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); await c2.route('**/*', route); pg = await c2.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/#fam-the-hendersons-1'); await pg.wait_for_selector('#fam-own'); await pg.locator('#fam-own').scroll_into_view_if_needed(); await shot('own')
        g = pg.locator(f'#ft-area [data-pid="{who("Tom")["id"]}"]'); await g.scroll_into_view_if_needed(); await g.tap(); await pg.tap('[data-own]'); await pg.wait_for_selector('#fc-email'); assert 'used to save your tree' in await pg.inner_text('#view')
        tree['mine'] = True; await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fc-box button[type=submit]'); await pg.wait_for_selector('#fc-code'); await pg.fill('#fc-code', '123456'); await pg.click('#fc-box button[type=submit]')
        await pg.wait_for_selector('#fm'); assert 'Tom' in await pg.inner_text('#fm h2')
        await pg.goto(BASE + '/#fam-the-hendersons-1'); await pg.wait_for_selector('.fam-hero a[href^="#fam-edit"]'); assert not await pg.locator('#fam-own').count()
        # 10 free family photos, then the $29.99 offer; coming back from paying opens the new spaces
        async def photos(used, limit, q=''):
            room.update(used=used, limit=limit); await pg.goto('about:blank'); await pg.goto(BASE + '/' + q + '#fam-edit-the-hendersons-1'); await pg.wait_for_selector('#ft-area [data-pid]')
            if not q: await pg.tap('#fe-photos summary')
        await photos(4, 10); assert '4 of 10 free' in await pg.inner_text('#fph-room') and not await pg.locator('#fph-buy').count() and await pg.is_visible('#fe-pf'); await pg.locator('#fph-room').scroll_into_view_if_needed(); await shot('ph1')
        await photos(9, 10); assert await pg.is_visible('#fph-buy')
        await pg.set_input_files('#fph-file', [{'name': f'{i}.png', 'mimeType': 'image/png', 'buffer': b'x'} for i in range(2)]); await pg.evaluate("document.querySelector('#fe-pf').requestSubmit()"); await pg.wait_for_selector('#fph-err:not([hidden])'); assert 'You chose 2 photos and there is 1 space' in await pg.inner_text('#fph-err')
        await photos(10, 10); assert not await pg.is_visible('#fe-pf') and (await pg.get_attribute('#fph-buy', 'href')) == '/family-photos/checkout?tree=t1'; await pg.locator('#fph-room').scroll_into_view_if_needed(); await shot('ph2')
        room.update(used=10, limit=10); await pg.goto('about:blank'); await pg.goto(BASE + '/?photos=paid#fam-edit-the-hendersons-1'); await pg.wait_for_selector('.ft-note'); room['limit'] = 60
        await pg.wait_for_function("document.querySelector('#ft-note').innerText.includes('50 more family photos')", timeout=9000); assert await pg.is_visible('#fe-pf') and 'photos=' not in pg.url; await shot('ph3')
        # a cover photo; tapping it goes through the person's other photos
        tom = who('Tom'); tom['photo_url'] = 'https://x.supabase.co/ph/cover.svg'
        gallery.extend([{'id': 'g1', 'url': 'https://x.supabase.co/ph/wed.svg', 'caption': 'Wedding of Tom and Kay', 'year': '1968', 'people': [tom['id'], who('Kay')['id']]}, {'id': 'g2', 'url': 'https://x.supabase.co/ph/farm.svg', 'caption': 'The farm', 'year': None, 'people': [tom['id']]}, {'id': 'g3', 'url': 'https://x.supabase.co/ph/other.svg', 'caption': 'Not Tom', 'year': None, 'people': [who('Ann')['id']]}])
        async def viewer(name):
            assert 'See all 3 photos' in await pg.inner_text('[data-photos]'); await pg.wait_for_timeout(300); await shot(name + '1'); await pg.tap('[data-photos]'); await pg.wait_for_selector('.ttv')
            assert 'Photo 1 of 3' in await pg.inner_text('.ttv'); await pg.tap('.ttv-f'); assert 'Wedding of Tom and Kay (1968)' in await pg.inner_text('.ttv-cap'); await pg.wait_for_timeout(200); await shot(name + '2')
            await pg.tap('.ttv-f'); assert 'The farm' in await pg.inner_text('.ttv-cap'); await pg.keyboard.press('ArrowRight'); assert 'Photo 1 of 3' in await pg.inner_text('.ttv-n')
            bx = await pg.locator('.ttv').bounding_box(); assert bx['width'] == 390 and bx['height'] == 844, bx
            await pg.tap('.ttv-x'); assert not await pg.locator('.ttv').count()
        await pg.goto('about:blank'); await pg.goto(BASE + '/#fam-edit-the-hendersons-1'); await pg.wait_for_selector('#ft-area [data-pid]'); await tap('Tom'); await viewer('cov')
        await pg.tap('#fm-photos'); assert await pg.is_checked(f'.fam-tagpick input[value="{tom["id"]}"]') and await pg.locator('.fam-tagpick input:checked').count() == 1 and await pg.is_visible('#fph-file')
        await pg.goto('about:blank'); await pg.goto(BASE + '/#fam-the-hendersons-1'); await pg.wait_for_selector('#ft-area [data-pid]'); g = pg.locator(f'#ft-area [data-pid="{tom["id"]}"]'); await g.scroll_into_view_if_needed(); await g.tap(); await viewer('vis')
        await pg.tap('#fam-detail [data-close]'); await pg.locator('#fam-photos img').nth(2).tap(); assert 'Photo 3 of 3' in await pg.inner_text('.ttv-n'); await pg.keyboard.press('Escape'); assert not await pg.locator('.ttv').count()
        assert not errs, errs
        await b.close(); print('family trees grow every way: all checks passed')
asyncio.run(main())
