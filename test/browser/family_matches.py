""""Is this your family?": the builder sees possible cemetery records and says yes, no or not sure.
Needs: node test/server.js 3000. Run: SBJS=/path/supabase.js python3 test/browser/family_matches.py [shots folder]"""
import asyncio, json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
SESSION = {'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 9999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
S = {'mine': True, 'said': [], 'bad': False, 'm': [{'person': 'p1', 'records': [{'id': 'r1', 'name': 'Smith, John <b>', 'born': 'Mar 3, 1880', 'died': '1950', 'town': 'wapella-sk', 'town_name': 'Wapella, SK', 'cemetery': 'Hill Cemetery'}, {'id': 'r2', 'name': 'John Smith', 'born': '1881', 'died': None, 'town': 'midale-sk', 'town_name': 'Midale, SK', 'cemetery': None}]}, {'person': 'p2', 'records': [{'id': 'r3', 'name': 'Mary Reid', 'born': None, 'died': '1970', 'town': 'midale-sk', 'town_name': 'Midale, SK', 'cemetery': None}]}, {'person': 'gone', 'records': [{'id': 'r4', 'name': 'X', 'town': 'w'}]}], 'c': {'asked': False, 'ok': False, 'phone': None}, 'db': True, 'sent': [], 'fail': False}
P = {'id': 'p0', 'given': 'Ann', 'surname': 'Henderson', 'living': True, 'parent1': None, 'parent2': None}
J = {'id': 'p1', 'given': 'John', 'surname': 'Smith', 'living': False, 'born_label': '1880', 'parent1': None, 'parent2': None}
M = {'id': 'p2', 'given': 'Mary', 'surname': 'Reid', 'living': False, 'died_label': 'May 1970', 'parent1': None, 'parent2': None}
def tree(): return {'id': 't1', 'slug': 'hend', 'title': 'The Henderson family', 'surname': 'Henderson', 'intro': '', 'owner_name': 'Ann Henderson', 'status': 'published', 'mine': S['mine'], 'towns': [], 'people': [dict(P, parent1='p1', parent2='p2'), J, M], 'unions': [], 'root': 'p0', 'pos': {}}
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
                if 'rpc/family_match_decide' in u:
                    d = json.loads(r.request.post_data); S['said'].append((d['p_person'], d['p_memorial'], d['p_yes']))
                    if S['bad']: return await js({'ok': False, 'error': "That record isn't there any more."})
                    for g in S['m']: g['records'] = [x for x in g['records'] if x['id'] != d['p_memorial'] and not (d['p_yes'] and g['person'] == d['p_person'])]
                    return await js({'ok': True})
                if 'rpc/family_matches' in u: return await js(S['m'] if S['db'] else {'message': 'x'}, 200 if S['db'] else 404)
                if '/rpc/' in u and 'family' in u: return await js([])
                return await base(r)
            await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return pg
        errs = []
        async def shot(pg, sel, n):
            if SHOTS: await pg.locator(sel).scroll_into_view_if_needed(); await pg.screenshot(path=f'{SHOTS}/{n}.png')
        pg = await ctx(True); await pg.goto(BASE + '/#fam-edit-hend'); await pg.wait_for_selector('#fe-match [data-mt]')
        t = await pg.inner_text('#fe-match'); assert '3 names' in t and 'Hill Cemetery, Wapella, SK' in t and 'Smith, John <b>' in t and 'born 1880' in t, t
        assert await pg.evaluate('document.documentElement.scrollWidth') == 390; await shot(pg, '#fe-match h2', 'match')
        assert await pg.get_attribute('#fe-match a', 'href') == '/wapella-sk/remembrance/r1'
        S['bad'] = True; await pg.click('[data-mt="0"] [data-mv=yes]'); await pg.wait_for_function("document.querySelector('#fe-match .fam-err:not([hidden])')"); S['bad'] = False
        await pg.click('[data-mt="1"] [data-mv=later]'); await pg.wait_for_function("document.querySelectorAll('#fe-match [data-mt]').length===2"); assert len(S['said']) == 1, 'not sure saves nothing'
        await pg.click('[data-mt="1"] [data-mv=no]'); await pg.wait_for_function("document.querySelectorAll('#fe-match [data-mt]').length===1"); assert S['said'][-1] == ('p2', 'r3', False)
        await pg.click('[data-mt="0"] [data-mv=yes]'); await pg.wait_for_function("document.querySelector('#fe-match').innerText.includes('John Smith is now connected')"); assert S['said'][-1] == ('p1', 'r1', True) and not await pg.query_selector('#fe-match [data-mt]')
        S['db'] = False; await pg.reload(); await pg.wait_for_selector('#ft-area [data-pid]'); await pg.wait_for_timeout(400); assert not (await pg.inner_text('#fe-match')).strip()
        S['db'] = True; S['mine'] = False; v = await ctx(False); await v.goto(BASE + '/#fam-hend'); await v.wait_for_selector('#ft-area'); await v.wait_for_timeout(300); assert not await v.query_selector('#fe-match'), 'visitors never see it'
        assert not errs, errs; print('family matches: all checks passed'); await b.close()
asyncio.run(main())
