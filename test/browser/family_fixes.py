"""Fixes from the Dec 30 2026 family tree test: built by, message confirmation, visitor view, heart, menu, sign out, dates.
Needs: node test/server.js 3000. Run: SBJS=/path/supabase.js python3 test/browser/family_fixes.py [shots folder]"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
USER = {'id': '11111111-1111-1111-1111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca'}
SESSION = {'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.mine', 'token_type': 'bearer', 'expires_in': 9999999, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
PP = lambda i, g, **k: dict({'id': i, 'given': g, 'surname': 'Henderson', 'living': True, 'parent1': None, 'parent2': None}, **k)
def tree(mine):
    ppl = [PP('p0', 'Ann', parent1='p1', parent2='p2'), PP('p1', 'Christopher'), PP('p2', 'Wilhelmina', living=False, born_year=1950, died_year=2001), PP('p3', 'Bartholomewson', living=False, born_year=1970, died_year=2010)]
    if not mine: ppl[0]['surname'] = ppl[1]['surname'] = ''
    return {'id': 't1', 'slug': 'hend', 'title': 'The Henderson family', 'surname': 'Henderson', 'intro': '', 'owner_name': 'Ann', 'status': 'published', 'mine': mine, 'towns': [], 'people': ppl, 'unions': [{'id': 'u1', 'a': 'p1', 'b': 'p2', 'label': ''}, {'id': 'u2', 'a': 'p0', 'b': 'p3', 'label': ''}], 'root': 'p0', 'pos': {}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox']); base = make_route(); errs = []; calls = []
        async def ctx(login, w=390):
            c = await b.new_context(viewport={'width': w, 'height': 844 if w < 700 else 800}, has_touch=w < 700, is_mobile=w < 700)
            if login: await c.add_init_script("if(!sessionStorage.x){sessionStorage.x=1;localStorage.setItem('sb-zpqwrzsgpwwjrlbnfynn-auth-token', %s)}" % json.dumps(json.dumps(SESSION)))
            async def route(r):
                u, m = r.request.url, r.request.method; mine = 'mine' in (r.request.headers.get('authorization') or '')
                js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
                if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
                if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
                if '/functions/v1/family-contact' in u: return await js({'ok': True})
                if '/auth/v1/logout' in u: return await r.fulfill(status=204, headers=CORS)
                if '/auth/v1/' in u: return await js(USER)
                if 'rpc/family_get' in u: return await js(tree(mine))
                if 'rpc/family_contact_open' in u: return await js(True)
                if 'rpc/follow' in u: return await js({'unseen': 2, 'follows': []})
                if '/rest/v1/family_' in u and m in ('POST', 'PATCH'):
                    calls.append((u.split('/rest/v1/')[1].split('?')[0], json.loads(r.request.post_data))); return await js({'id': f'id{len(calls)}', 'slug': 'hend'}, 201)
                if '/rpc/' in u and 'family' in u: return await js([])
                return await base(r)
            await c.route('**/*', route); pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); return pg
        shot = lambda pg, n: pg.screenshot(path=f'{SHOTS}/{n}.png') if SHOTS else asyncio.sleep(0)
        inview = "s => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }"
        # 2. message confirmation, signed out on a phone
        v = await ctx(False); await v.goto(BASE + '/#fam-hend'); await v.click('#ms-open'); await v.fill('#ms-name', 'Sam'); await v.fill('#ms-email', 's@e.ca'); await v.fill('#ms-msg', 'My gran was a Henderson from Wapella.')
        await v.click('#ms-form button[type=submit]'); await v.wait_for_selector('#ms-done',timeout=4000); await v.wait_for_timeout(700); await shot(v, 'fx-sent')
        assert await v.evaluate(inview, '#ms-done') and await v.evaluate("document.activeElement.id") == 'ms-done'
        # the heart is clear of both names
        hit = """() => { const h = document.querySelector('#ft-area .ft-hearts circle').getBoundingClientRect(); return [...document.querySelectorAll('#ft-area .ft-box text')].filter(t => t.getAttribute('font-weight') === 'bold').filter(t => { const r = t.getBoundingClientRect(); return r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top }).map(t => t.textContent) }"""
        assert await v.locator('#ft-area .ft-hearts circle').count() == 2
        hits = hit.replace("const h = document.querySelector('#ft-area .ft-hearts circle').getBoundingClientRect(); return", "return [...document.querySelectorAll('#ft-area .ft-hearts circle')].flatMap(c => { const h = c.getBoundingClientRect(); return").replace(".map(t => t.textContent) }", ".map(t => t.textContent) }) }")
        assert await v.evaluate(hits) == [], await v.evaluate(hits)
        if SHOTS: await v.locator('#ft-area').scroll_into_view_if_needed(); await shot(v, 'fx-heart')
        # 4. visitor view, from the owner's edit page: same as signed out
        pub = await v.evaluate("document.querySelector('#view').innerText"); assert 'Edit this tree' not in pub
        o = await ctx(True); await o.goto(BASE + '/#fam-edit-hend'); await o.click('text=View as visitors see it'); await o.wait_for_selector('#fam-preview'); await o.wait_for_selector('#ms-open'); await o.wait_for_timeout(300); await shot(o, 'fx-visitor')
        seen = await o.inner_text('#view'); assert 'Edit this tree' not in seen and 'Is this your tree?' in seen and await o.evaluate('document.documentElement.scrollWidth') == 390
        await v.reload(); await v.wait_for_selector('#ms-open'); await v.wait_for_timeout(300); a = (await v.inner_text('#view')).split('\n'); c = seen.split('\n'); assert [x for x in c if x.strip() and x not in a and 'visitors see' not in x and 'signed in' not in x and 'Back to editing' not in x] == []
        await o.click('text=Back to editing'); await o.wait_for_selector('#fe-tf', state='attached')
        await o.goto(BASE + '/#fam-hend'); await o.wait_for_selector('text=Edit this tree'); assert not await o.query_selector('#fam-preview')
        # dates: warned once, then allowed
        await o.goto(BASE + '/#fam-edit-hend'); await o.wait_for_selector('#ft-area [data-pid=p1]'); await o.evaluate("document.querySelector('#ft-area [data-pid=p2]').dispatchEvent(new MouseEvent('click',{bubbles:true}))"); await o.wait_for_timeout(400)
        if await o.query_selector('#fm-edit'): await o.click('#fm-edit')
        await o.wait_for_selector('#fp'); calls.clear(); await o.fill('#fp-born', '1870'); await o.fill('#fp-died', '1907'); await o.click('#fp button[type=submit]'); await o.wait_for_selector('#fp-err:not([hidden])'); await shot(o, 'fx-dates')
        assert '1907' in await o.inner_text('#fp-err') and not calls, await o.inner_text('#fp-err')
        await o.click('#fp button[type=submit]'); await o.wait_for_timeout(500); assert calls and calls[0][1]['died_year'] == 1907
        # menu on one line, and Following goes when they sign out
        for w in (1024, 1152, 1280, 1440):
            d = await ctx(True, w); await d.goto(BASE + '/#families'); await d.wait_for_selector('.tt-bell'); await d.wait_for_selector('#fam-out'); await d.wait_for_timeout(300); await shot(d, f'fx-menu{w}')
            tops = await d.evaluate("[...document.querySelectorAll('nav.main > *')].filter(e=>e.offsetWidth).map(e=>[e.textContent.trim(), Math.round(e.getBoundingClientRect().top+e.offsetHeight/2)])")
            print(w, 'one line' if max(t[1] for t in tops) - min(t[1] for t in tops) < 12 else ('WRAPS', tops))
            assert max(t[1] for t in tops) - min(t[1] for t in tops) < 12
        await d.click('#fam-out'); await d.wait_for_function("!document.querySelector('.tt-bell') && !document.querySelector('#fam-out')")
        # 1. a new tree says first name only
        n = await ctx(True); await n.goto(BASE + '/#fam-new'); await n.wait_for_selector('#fs-go'); calls.clear(); await n.fill('#fs-g', 'Testtwo Ann'); await n.fill('#fs-s', 'Jones'); assert await n.is_checked('#fs-by [value=first]') and await n.evaluate('document.documentElement.scrollWidth') == 390; await n.locator('#fs-by').scroll_into_view_if_needed(); await shot(n, 'fx-by')
        await n.click('#fs-go'); await n.wait_for_function("location.hash.startsWith('#fam-edit')"); t = [x[1] for x in calls if x[0] == 'family_trees'][0]; assert t['owner_name'] == 'Testtwo', t
        await n.wait_for_selector('#fe-tf', state='attached'); assert 'however you want it shown' in await n.text_content('#fe-settings')
        for by, want in (('full', 'Testtwo Ann Jones'), ('none', '')):
            await n.goto(BASE + '/#fam-new'); await n.reload(); await n.wait_for_selector('#fs-go'); calls.clear(); await n.fill('#fs-g', 'Testtwo Ann'); await n.fill('#fs-s', 'Jones'); await n.check(f'#fs-by [value={by}]')
            await n.reload(); await n.wait_for_selector('#fs-go'); assert await n.is_checked(f'#fs-by [value={by}]'), 'choice kept'
            await n.click('#fs-go'); await n.wait_for_function("location.hash.startsWith('#fam-edit')"); t = [x[1] for x in calls if x[0] == 'family_trees'][0]; assert t['owner_name'] == want, t
        assert not errs, errs; await b.close(); print('family tree fixes: all checks passed')
asyncio.run(main())
