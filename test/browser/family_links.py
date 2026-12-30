"""Two builders link their trees at the same person: ask, answer, unlink, and what visitors see.
Needs: node test/server.js 3000. Run: SBJS=/path/supabase.js python3 test/browser/family_links.py [shots folder]"""
import asyncio, json, os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
SESSION = {'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 9999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
S = {'mine': True, 'said': [], 'bad': False, 'm': [], 'l': [
    {'link': 'l1', 'state': 'asked', 'person': 'p1', 'other': {'id': 'o1', 'name': 'John W. <b>Smith', 'maiden': '', 'born': 'about 1881', 'died': '1950', 'born_place': 'Ontario', 'slug': 'reid', 'title': 'The Reids', 'owner_name': 'Sam Reid'}},
    {'link': None, 'state': 'maybe', 'person': 'p2', 'other': {'id': 'o2', 'name': 'Mary Reid', 'maiden': 'Fox', 'born': None, 'died': '1970', 'born_place': '', 'slug': 'reid', 'title': 'The Reids', 'owner_name': 'Sam Reid'}},
    {'link': None, 'state': 'maybe', 'person': 'gone', 'other': {'id': 'o3', 'name': 'X', 'slug': 'r', 'title': 'R'}}], 'c': {'asked': False, 'ok': False, 'phone': None}, 'db': True, 'sent': [], 'fail': False}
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
                if 'rpc/family_links_mine' in u: return await js(S['l'] if S['db'] else {'message': 'x'}, 200 if S['db'] else 404)
                if 'rpc/family_links_get' in u: return await js([{'person': 'p1', 'slug': 'reid', 'title': 'The Reids', 'owner_name': 'Sam Reid'}] if S['db'] else {'message': 'x'}, 200 if S['db'] else 404)
                if 'rpc/family_link_say' in u:
                    d = json.loads(r.request.post_data); S['said'].append((d['p_person'], d['p_other'], d['p_yes']))
                    if S['bad']: return await js({'ok': False, 'error': "These two can't be linked right now."})
                    m = next(x for x in S['l'] if x['other']['id'] == d['p_other']); m['state'] = {('asked', True): 'linked', ('maybe', True): 'waiting', ('waiting', False): 'maybe'}.get((m['state'], d['p_yes']), 'no')
                    st = m['state']; S['l'] = [x for x in S['l'] if x['state'] != 'no']; return await js({'ok': True, 'state': st})
                if 'rpc/family_matches' in u: return await js(S['m'] if S['db'] else {'message': 'x'}, 200 if S['db'] else 404)
                if '/rpc/' in u and 'family' in u: return await js([])
                return await base(r)
            await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return pg
        errs = []
        async def shot(pg, sel, n):
            if SHOTS: await pg.locator(sel).scroll_into_view_if_needed(); await pg.screenshot(path=f'{SHOTS}/{n}.png')
        pg = await ctx(True); await pg.goto(BASE + '/#fam-edit-hend'); await pg.wait_for_selector('#fe-links [data-lk]'); t = await pg.inner_text('#fe-links')
        assert 'Sam Reid asked: is this the same person?' in t and 'John W. <b>Smith' in t and 'née Fox' in t and await pg.locator('#fe-links [data-lk]').count() == 2, t
        assert await pg.evaluate('document.documentElement.scrollWidth') == 390; await shot(pg, '#fe-links h2', 'link')
        S['bad'] = True; await pg.click('[data-lk="0"] [data-lv=yes]'); await pg.wait_for_selector('#fe-links .fam-err:not([hidden])'); S['bad'] = False
        await pg.click('[data-lk="0"] [data-lv=yes]'); await pg.wait_for_function("document.querySelector('#fe-links').innerText.includes('Your tree is now linked to The Reids')"); assert S['said'][-1] == ('p1', 'o1', True)
        await pg.click('#fe-links [data-lv=yes]'); await pg.wait_for_function("document.querySelector('#fe-links').innerText.includes('waiting for Sam Reid')"); assert S['said'][-1] == ('p2', 'o2', True); await shot(pg, '#fe-links h2', 'linked')
        await pg.click('text=Take it back'); await pg.wait_for_selector('#fe-links [data-lv=yes]'); await pg.click('#fe-links [data-lv=later]'); await pg.wait_for_function("!document.querySelector('#fe-links [data-lv=yes]')")
        n = len(S['said']); await pg.click('text=Unlink'); assert len(S['said']) == n, 'asks first'; await pg.click('text=Tap again to unlink'); await pg.wait_for_function("!document.querySelector('#fe-links').innerText.trim()"); assert S['said'][-1] == ('p1', 'o1', False)
        S['mine'] = False; v = await ctx(False); await v.goto(BASE + '/#fam-hend'); await v.wait_for_selector('#fam-linked'); t = await v.inner_text('#fam-linked'); assert 'The Reids' in t and 'John Smith' in t; await shot(v, '#fam-linked', 'linkpub')
        await v.locator('#ft-area [data-pid=p1]').first.dispatch_event('click'); await v.wait_for_selector('#fam-detail'); assert await v.get_attribute('#fam-detail a.fam-chip', 'href') == '#fam-reid'
        S['db'] = False; await v.reload(); await v.wait_for_selector('#ft-area'); await v.wait_for_timeout(300); assert not await v.query_selector('#fam-linked')
        assert not errs, errs; print('family links: all checks passed'); await b.close()
asyncio.run(main())
