"""Start a family tree with no account, save it with an emailed code. Needs: node test/server.js 3000, and SBJS=path to supabase-js umd file.
Run: SBJS=/path/supabase.js python3 test/browser/tree_start.py [shots folder]"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); base = make_route(); calls = []; codes = {'ok': False}
        async def route(r):
            u, m = r.request.url, r.request.method
            js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
            if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            if '/functions/v1/login-code' in u: calls.append(('code', json.loads(r.request.post_data))); return await js({'ok': True})
            if '/auth/v1/verify' in u:
                calls.append(('verify', json.loads(r.request.post_data)))
                if json.loads(r.request.post_data)['token'] != '123456': return await js({'code': 403, 'error_code': 'otp_expired', 'msg': 'bad'}, 403)
                return await js({'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 3600, 'refresh_token': 'r', 'user': USER})
            if '/auth/v1/' in u: return await js(USER)
            if '/rest/v1/' in u and m in ('POST', 'PATCH') and '/rpc/' not in u:
                t = u.split('/rest/v1/')[1].split('?')[0]; body = json.loads(r.request.post_data); calls.append((m + ' ' + t, body))
                return await js({'id': f'id{len(calls)}', 'slug': 'the-hendersons-1'}, 201 if m == 'POST' else 200)
            if 'rpc/family_get' in u: return await js({'id': 'id1', 'slug': 'the-hendersons-1', 'title': 'The Henderson family', 'surname': 'Henderson', 'intro': '', 'owner_name': '', 'status': 'published', 'mine': True, 'root': None, 'pos': {}, 'towns': [], 'people': [], 'unions': []})
            if '/rpc/' in u and 'family' in u: return await js([])
            if '/memorials' in u and 'id=eq.wap-0001' in u and 'object' in (r.request.headers.get('accept') or ''): return await js({'id': 'wap-0001', 'town': 'wapella-sk', 'name': 'John Henderson', 'birth_date_label': '1880', 'death_date_label': '1950'})
            return await base(r)
        await c.route('**/*', route)
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        shot = lambda n: pg.screenshot(path=f'{SHOTS}/{n}.png', full_page=True) if SHOTS else asyncio.sleep(0)
        # town page: the family box is right under the town name, above the book box
        await pg.goto(BASE + '/wapella-sk'); await pg.wait_for_selector('.tx-search'); await pg.wait_for_timeout(900)
        order = await pg.evaluate("[...document.querySelectorAll('#view > section')].map(s=>s.id||s.className).slice(0,4)")
        assert 'tx-search' in order[1], order
        await pg.fill('#tx-q', 'Anderson'); await pg.click('.tx-search button[type=submit]'); await pg.wait_for_selector('.tx-add'); await shot('tree0')
        # start from a remembrance name
        await pg.goto(BASE + '/#fam-new~wapella-sk~wap-0001'); await pg.reload(); await pg.wait_for_selector('#fs-mem')
        await pg.click('[data-who="00"]'); assert await pg.is_visible('#fs-tip')
        await pg.fill('#fs-g', 'Ann'); await pg.fill('#fs-s', 'Henderson'); await pg.fill('#fs-g0', 'Bill'); await pg.focus('#fs-s0')
        assert await pg.input_value('#fs-s0') == 'Henderson'
        await pg.fill('#fs-g1', 'Mary'); await pg.fill('#fs-s1', 'Kerr'); await pg.wait_for_timeout(400)
        assert await pg.is_visible('#fs-g00') and not await pg.is_visible('#fs-g10') and not await pg.is_visible('#fs-tip'); await pg.evaluate('document.activeElement.blur()'); await shot('tree1')
        await pg.click('#fs-more'); assert await pg.is_visible('#fs-g10')
        await pg.reload(); await pg.wait_for_selector('#fs-g'); assert await pg.input_value('#fs-g1') == 'Mary', 'typed names survive a reload'
        assert await pg.locator('#fs-mem').count() == 0
        # needs a first name before sending a code
        await pg.fill('#fs-g', ''); await pg.fill('#fc-email', 'a@b.ca'); await pg.click('#fs-savebox button[type=submit]')
        assert 'first name' in await pg.inner_text('#fs-err') and not [x for x in calls if x[0] == 'code']
        await pg.fill('#fs-g', 'Ann'); await pg.click('#fs-savebox button[type=submit]'); await pg.wait_for_selector('#fc-code'); await shot('tree2')
        await pg.fill('#fc-code', '999999'); await pg.click('#fs-savebox button[type=submit]'); await pg.wait_for_selector('#fc-err:not([hidden])')
        await pg.fill('#fc-code', '123 456'); await pg.click('#fs-savebox button[type=submit]')
        await pg.wait_for_function("location.hash==='#fam-edit-the-hendersons-1'"); await pg.wait_for_timeout(600)
        ppl = [x[1] for x in calls if x[0] == 'POST family_people']
        assert [x['given'] for x in ppl] == ['John', 'Bill', 'Mary', 'Ann'], ppl
        ids = ['id' + str(calls.index(('POST family_people', x)) + 1) for x in ppl]
        assert ppl[0]['memorial_id'] == 'wap-0001' and ppl[0]['living'] is False and ppl[1]['parent1'] == ids[0] and ppl[3]['parent1'] == ids[1] and ppl[3]['parent2'] == ids[2] and ppl[3]['living'] is True
        assert [x for x in calls if x[0] == 'POST family_trees'][0][1]['title'] == 'The Henderson family'
        assert [x for x in calls if x[0] == 'POST family_tree_towns'][0][1]['town'] == 'wapella-sk'
        assert await pg.evaluate("localStorage.getItem('tt-tree-draft')") is None
        # log in page: code first, password still there
        c2 = await b.new_context(viewport={'width': 390, 'height': 844}); await c2.route('**/*', route); pg = await c2.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/#fam-login'); await pg.wait_for_selector('#fc-email'); await shot('login'); await pg.click('#fc-pass'); await pg.wait_for_selector('#fa-pass')
        assert not errs, errs
        await b.close(); print('start a tree without an account: all checks passed')
asyncio.run(main())
