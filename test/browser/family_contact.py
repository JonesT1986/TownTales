"""Relatives can message a tree's builder: the builder is asked, a visitor writes, the builder sends their number.
Needs: node test/server.js 3000. Run: SBJS=/path/supabase.js python3 test/browser/family_contact.py [shots folder]"""
import asyncio, json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
SESSION = {'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 9999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
S = {'mine': True, 'c': {'asked': False, 'ok': False, 'phone': None}, 'db': True, 'sent': [], 'fail': False}
P = {'id': 'p0', 'given': 'Ann', 'surname': 'Henderson', 'living': True, 'parent1': None, 'parent2': None}
def tree(): return {'id': 't1', 'slug': 'hend', 'title': 'The Henderson family', 'surname': 'Henderson', 'intro': '', 'owner_name': 'Ann Henderson', 'status': 'published', 'mine': S['mine'], 'towns': [], 'people': [P], 'unions': [], 'root': 'p0', 'pos': {}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox']); base = make_route()
        async def ctx(login):
            c = await b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
            if login: await c.add_init_script("localStorage.setItem('sb-zpqwrzsgpwwjrlbnfynn-auth-token', %s)" % json.dumps(json.dumps(SESSION)))
            async def route(r):
                u, m = r.request.url, r.request.method
                js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
                if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
                if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
                if '/functions/v1/family-contact' in u:
                    d = json.loads(r.request.post_data); S['sent'].append((d, r.request.headers.get('authorization')))
                    if S['fail']: return await js({'error': 'Too many messages today. Please try again tomorrow.'}, 429)
                    return await js({'ok': True, 'name': 'Sam Reid', 'tree': 'The Henderson family', 'slug': 'hend', 'phone': '306-555-0123', 'sent': False})
                if '/auth/v1/' in u: return await js(USER)
                if 'rpc/family_get' in u: return await js(tree())
                if 'rpc/family_contact' in u:
                    if not S['db']: return await js({'message': 'no function'}, 404)
                    d = json.loads(r.request.post_data)
                    if 'mine' in u: return await js(S['c'])
                    if 'open' in u: return await js(S['c']['ok'])
                    if d['p_phone'] == 'abc': return await js({'ok': False, 'error': "That phone number doesn't look right."})
                    S['c'] = {'asked': True, 'ok': d['p_ok'], 'phone': d['p_phone'] or None}; return await js({'ok': True})
                if '/rpc/' in u and 'family' in u: return await js([])
                return await base(r)
            await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return pg
        errs = []
        async def shot(pg, sel, n):
            if SHOTS: await pg.locator(sel).scroll_into_view_if_needed(); await pg.screenshot(path=f'{SHOTS}/{n}.png')
        # builder is asked
        pg = await ctx(True); await pg.goto(BASE + '/#fam-edit-hend'); await pg.wait_for_selector('#ct-form'); await shot(pg, '#ct-form', 'ask')
        assert await pg.evaluate('document.documentElement.scrollWidth') == 390
        await pg.fill('#ct-phone', 'abc'); await pg.click('#ct-form button[type=submit]'); await pg.wait_for_selector('#ct-err:not([hidden])'); assert not S['c']['ok']
        await pg.fill('#ct-phone', '306-555-0123'); await pg.click('#ct-form button[type=submit]'); await pg.wait_for_selector('#ct-change'); assert S['c'] == {'asked': True, 'ok': True, 'phone': '306-555-0123'}
        await shot(pg, '#fe-contact', 'on')
        await pg.click('#ct-change'); await pg.click('#ct-no'); await pg.wait_for_function("document.querySelector('#fe-contact').innerText.includes('are off')"); assert not S['c']['ok'] and S['c']['phone'] is None
        # visitor: off = nothing shows
        S['mine'] = False; v = await ctx(False); await v.goto(BASE + '/#fam-hend'); await v.wait_for_selector('#ft-area'); await v.wait_for_timeout(500); assert not await v.query_selector('#ms-open')
        # visitor writes
        S['c'] = {'asked': True, 'ok': True, 'phone': '306-555-0123'}; await v.reload(); await v.wait_for_selector('#ms-open'); assert '555-0123' not in await v.content()
        await v.click('#ms-open'); await v.click('#ms-form button[type=submit]'); assert 'name' in await v.inner_text('#ms-err') and not S['sent']
        await v.fill('#ms-name', 'Sam Reid'); await v.fill('#ms-email', 'sam@example.com'); await v.fill('#ms-msg', 'My gran was a Henderson from Wapella.'); await shot(v, '#ms-form', 'write')
        S['fail'] = True; await v.click('#ms-form button[type=submit]'); await v.wait_for_function("document.querySelector('#ms-err').innerText.includes('tomorrow')"); assert await v.input_value('#ms-msg'), 'message kept'
        S['fail'] = False; await v.click('#ms-form button[type=submit]'); await v.wait_for_selector('#fam-contact [role=status]'); d = S['sent'][-1][0]; assert d['action'] == 'send' and d['tree'] == 'hend' and d['name'] == 'Sam Reid' and d['hp'] == ''
        assert await v.evaluate('document.documentElement.scrollWidth') == 390
        # number page: logged out is sent to log in, logged in must press the button
        S['sent'].clear(); await v.goto(BASE + '/#fam-number-x'); await v.wait_for_function("location.hash==='#fam-login'"); assert not S['sent']
        S['mine'] = True; await pg.goto(BASE + '/#fam-number-abc'); await pg.wait_for_selector('#fn-yes'); assert {x[0]['action'] for x in S['sent']} == {'peek'} and S['sent'][0][1] == 'Bearer ' + SESSION['access_token']
        await shot(pg, '#fn-yes', 'number'); await pg.click('#fn-yes'); await pg.wait_for_function("document.body.innerText.includes('now has your phone number')"); assert S['sent'][-1][0] == {'action': 'number', 'id': 'abc'}
        # database step not run yet: nothing shows and the pages still work
        S['db'] = False; await pg.goto(BASE + '/#fam-edit-hend'); await pg.wait_for_selector('#ft-area [data-pid]'); await pg.wait_for_timeout(400); assert not (await pg.inner_text('#fe-contact')).strip()
        S['mine'] = False; await v.goto(BASE + '/#fam-hend'); await v.wait_for_selector('#ft-area'); await v.wait_for_timeout(400); assert not await v.query_selector('#ms-open')
        assert not errs, errs; print('family contact: all checks passed'); await b.close()
asyncio.run(main())
