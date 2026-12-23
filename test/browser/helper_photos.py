"""Invited relatives add and remove photos on a paid tree; the builder accepts. Needs: node test/server.js 3000, SBJS=path to supabase-js umd file.
Run: SBJS=/path/supabase.js python3 test/browser/helper_photos.py [shots folder]"""
import asyncio, base64, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
S = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
U = 'https://zpqwrzsgpwwjrlbnfynn.supabase.co/storage/v1/object/public/family/x/'
people = [{'id': 'p1', 'given': 'Tom', 'surname': 'Jones', 'living': False, 'parent1': None, 'parent2': None}, {'id': 'p2', 'given': 'Amy', 'surname': 'Jones', 'living': True, 'parent1': 'p1', 'parent2': None}]
tree = lambda **k: dict({'id': 't1', 'slug': 'jones-1', 'title': 'The Jones family', 'surname': 'Jones', 'intro': '', 'owner_name': 'Travis', 'status': 'published', 'towns': [], 'people': people, 'unions': [], 'root': 'p2', 'pos': {}}, **k)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox']); base = make_route(); errs = []
        st = {'role': 'helper', 'paid': False}; photos = [{'id': 'f1', 'url': U + 'old.jpg', 'caption': 'The farm', 'year': None, 'people': ['p1']}]; sug = []
        room = lambda: {'used': len(photos), 'limit': 60 if st['paid'] else 10, 'paid': st['paid'], 'waiting': sum(s['kind'] == 'photo_add' for s in sug)}
        async def route(r):
            u, m = r.request.url, r.request.method
            js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
            body = lambda: json.loads(r.request.post_data)
            if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            if '/object/public/family/' in u: return await r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#7a5a3c"/></svg>')
            if '/storage/v1/object/family' in u: return await js({'Key': 'k', 'Id': 'i'})
            if '/functions/v1/login-code' in u: return await js({'ok': True})
            if '/auth/v1/verify' in u: return await js({'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 3600, 'refresh_token': 'r', 'user': USER})
            if '/auth/v1/' in u: return await js(USER)
            own = st['role'] == 'owner'
            if 'rpc/family_get' in u: return await js(tree(mine=own))
            if 'rpc/family_helper_view' in u: return await js(None if own else tree(mine=False, helper=True))
            if 'rpc/family_photos_get' in u: return await js(photos)
            if 'rpc/family_photo_room' in u: return await js(room())
            if 'rpc/family_helpers_list' in u: return await js([{'id': 'h1', 'email': 'cousin@x.ca', 'joined': True}])
            if 'rpc/family_my_unsent' in u or 'rpc/family_suggestions_list' in u: return await js([dict(s, photo=next((f for f in photos if f['id'] == s['data'].get('photo')), None)) for s in sug if s['sent'] == ('suggestions_list' in u)])
            if 'rpc/family_suggest_photo' in u: d = body(); sug.append({'id': f's{len(sug)}', 'kind': d['p_kind'], 'data': d['p_data'], 'by': 'Cousin Bea', 'sent': False}); return await js({'ok': True})
            if 'rpc/family_withdraw' in u: i = body()['p_id']; sug[:] = [s for s in sug if s['id'] != i]; return await js({'ok': True})
            if 'rpc/family_submit' in u: [s.update(sent=True) for s in sug]; return await js({'ok': True, 'sent': len(sug)})
            if 'rpc/family_suggestion_decide' in u:
                d = body(); s = next(x for x in sug if x['id'] == d['p_id']); sug.remove(s)
                if d['p_accept']: photos.append(dict(s['data'], id=s['id'])) if s['kind'] == 'photo_add' else photos.remove(next(f for f in photos if f['id'] == s['data']['photo']))
                return await js({'ok': True})
            if '/rpc/' in u and 'family' in u: return await js([])
            return await base(r)
        c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        shot = lambda n: pg.screenshot(path=f'{S}/{n}.png') if S else asyncio.sleep(0)
        async def go(h): await pg.goto('about:blank'); await pg.goto(BASE + '/#' + h)
        await go('fam-login'); await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fc-box button[type=submit]'); await pg.wait_for_selector('#fc-code'); await pg.fill('#fc-code', '123456'); await pg.click('#fc-box button[type=submit]'); await pg.wait_for_timeout(500)
        # not paid: helpers see the photos and are told how it opens up
        await go('fam-jones-1'); await pg.wait_for_selector('#fam-photos'); assert 'once Travis gets the photo pack' in await pg.inner_text('#fam-photos') and not await pg.locator('#hp-form').count()
        # paid: add from a person, several at once
        st['paid'] = True; await go('fam-jones-1'); await pg.wait_for_selector('#hp-form'); assert '59 spaces left' in await pg.inner_text('#fam-photos')
        g = pg.locator('#ft-area [data-pid="p1"]'); await g.scroll_into_view_if_needed(); await g.tap(); await pg.tap('[data-hpadd]'); assert await pg.is_checked('#hp-form input[value=p1]') and not await pg.is_checked('#hp-form input[value=p2]')
        await pg.set_input_files('#hp-file', [{'name': f'{i}.png', 'mimeType': 'image/png', 'buffer': PNG} for i in range(3)]); await pg.fill('#hp-cap', 'Wedding'); await pg.locator('#hp-form').scroll_into_view_if_needed(); await shot('hp1'); await pg.click('#hp-form button[type=submit]')
        await pg.wait_for_function("(document.querySelector('#fam-sg-box')||{}).innerText?.includes('(3)')"); assert sug[0]['data']['people'] == ['p1'] and '/family/' + USER['id'] + '/' in sug[0]['data']['url'], sug
        await pg.click('#fam-sg-box [data-wd]'); await pg.wait_for_function("document.querySelector('#fam-sg-box').innerText.includes('(2)')")
        await pg.click('#fam-photos details summary'); await pg.click('[data-hprm=f1]'); await pg.wait_for_function("document.querySelector('#fam-sg-box').innerText.includes('Remove a photo: The farm')"); await pg.locator('#fam-sg-box').scroll_into_view_if_needed(); await shot('hp2')
        assert len(photos) == 1; await pg.click('#fam-sg-done'); await pg.wait_for_function("document.querySelector('#fam-sg-box').innerText.includes('All sent')"); assert await pg.evaluate('document.documentElement.scrollWidth') == 390
        # the builder decides
        st['role'] = 'owner'; await go('fam-edit-jones-1'); await pg.wait_for_selector('#fh-allpics'); t = await pg.inner_text('#fe-helpers'); assert 'Cousin Bea wants to add this photo: Wedding' in t and 'wants to remove this photo: The farm' in t and 'they can add and remove family photos too' in t, t
        await pg.locator('#fh-allpics').scroll_into_view_if_needed(); await pg.wait_for_timeout(300); await shot('hp3'); await pg.locator('[data-sgpic]').first.tap(); assert await pg.is_visible('.ttv'); await pg.tap('.ttv-x')
        await pg.click('#fh-allpics'); await pg.wait_for_function("document.querySelector('#fe-helpers-count').innerText.startsWith('1 waiting')"); assert len(photos) == 3
        await pg.click('[data-sd][data-a="1"]'); await pg.wait_for_function("!document.querySelector('[data-sd]')"); assert [f['caption'] for f in photos] == ['Wedding', 'Wedding']
        assert not errs, errs; await b.close(); print('helper photos: all checks passed')
asyncio.run(main())
