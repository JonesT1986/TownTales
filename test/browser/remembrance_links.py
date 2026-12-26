"""Family tree -> remembrance page, typed cemetery name, and possible matches in admin. Needs: node test/server.js 3000, and SBJS=path to supabase-js umd file.
Run: SBJS=/path/supabase.js python3 test/browser/remembrance_links.py [shots folder]"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
UID = '11111111-1111-1111-1111-111111111111'
USER = {'id': UID, 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca', 'user_metadata': {}, 'app_metadata': {}, 'created_at': '2026-12-22T00:00:00Z'}
def person(i, given, living, **k): return dict({'id': i, 'given': given, 'surname': 'Smith', 'maiden': '', 'sex': '', 'born_label': '', 'born_year': None, 'born_place': '', 'died_label': '', 'died_year': None, 'died_place': '', 'living': living, 'bio': '', 'photo_url': '', 'parent1': None, 'parent2': None, 'town': None, 'town_name': None, 'memorial': None, 'memorial_waiting': False, 'history_town': None, 'history_family': None}, **k)
PEOPLE = [person('p1', 'John', False, born_label='1880', died_label='1950'), person('p2', 'Ann', True, parent1='p1')]
MATCH = {'family_id': 'm-1', 'record_id': 'c1', 'town': 'wapella-sk', 'family_status': 'pending', 'strong': True,
  'family': {'name': 'John Smith', 'maiden': None, 'born': '1880', 'died': '1950', 'cemetery': None, 'source': 'Submitted by Ann'}, 'record': {'name': 'Smith, John', 'maiden': None, 'born': '1880', 'died': 'Feb 20, 1950', 'cemetery': 'Hill Cemetery', 'source': 'GenWeb'}}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); base = make_route(); calls = []; found = []
        async def route(r):
            u, m = r.request.url, r.request.method
            js = lambda o, s=200: r.fulfill(status=s, content_type='application/json', headers=CORS, body=json.dumps(o))
            if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', headers=CORS, body=open(os.environ['SBJS'], encoding='utf8').read())
            if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
            body = json.loads(r.request.post_data or '{}') if m in ('POST', 'PATCH') and 'supabase.co' in u else None
            if '/auth/v1/' in u: return await js(USER)
            if '/functions/v1/admin-hub' in u:
                calls.append((body['action'], body))
                if body['action'] == 'today': return await js({'rows': [{'key': 'matches', 'label': 'Possible matches', 'tab': '', 'n': 2}]})
                if body['action'] == 'trees': return await js({'trees': []})
                if body['action'] == 'matches': return await js({'matches': [MATCH, dict(MATCH, record_id='c2', strong=False)], 'more': False})
                return await js({'ok': True, 'left_over': 0})
            if 'rpc/family_get' in u: return await js({'id': 't1', 'slug': 's', 'title': 'The Smith family', 'surname': 'Smith', 'intro': '', 'owner_name': 'Ann Smith', 'status': 'published', 'mine': True, 'root': 'p2', 'pos': {}, 'towns': [{'slug': 'wapella-sk', 'name': 'Wapella', 'prov': 'SK'}], 'people': PEOPLE, 'unions': []})
            if 'rpc/family_add_memorial' in u: calls.append(('add', body)); PEOPLE[0]['memorial_waiting'] = True; return await js({'ok': True, 'id': 'm-1'})
            if 'rpc/submit_memorial' in u: calls.append(('submit', body)); return await js({'ok': True, 'id': 'm-2'})
            if '/rpc/' in u and 'family' in u: return await js([])
            if '/rest/v1/' in u and m in ('POST', 'PATCH') and '/rpc/' not in u: calls.append((m + ' ' + u.split('/rest/v1/')[1].split('?')[0], body)); return await js({'id': 'new'}, 200)
            if '/memorials' in u and 'name=ilike' in u: return await js(found)
            return await base(r)
        await c.route('**/*', route)
        await c.add_init_script("if(!localStorage.getItem('off'))for(const k of ['sb-zpqwrzsgpwwjrlbnfynn-auth-token','tt-auth'])localStorage.setItem(k,JSON.stringify({access_token:'x.eyJleHAiOjQxMDI0NDQ4MDB9.x',token_type:'bearer',expires_in:3600,expires_at:4102444800,refresh_token:'r',user:%s}));sessionStorage.setItem('tt-admin','k')" % json.dumps(USER))
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        shot = lambda n: pg.screenshot(path=f'{SHOTS}/{n}.png') if SHOTS else asyncio.sleep(0)
        # ---- the tree
        await pg.goto(BASE + '/#fam-edit-s'); await pg.wait_for_selector('[data-pid="p1"]')
        await pg.click('[data-pid="p2"]'); await pg.wait_for_selector('#fm'); assert await pg.locator('#fm-rem').count() == 0, 'never for a living person'
        await pg.click('#fm-edit'); await pg.wait_for_selector('#fp'); await pg.wait_for_timeout(100); assert not await pg.is_visible('#fp-rembox')
        await pg.uncheck('#fp-living'); await pg.wait_for_timeout(50); assert await pg.is_visible('#fp-rembox'); await pg.click('#fp-close')
        await pg.click('[data-pid="p1"]'); await pg.wait_for_selector('#fm-rem'); await shot('rl1'); await pg.click('#fm-rem')
        await pg.wait_for_selector('#fp-remmore'); await pg.wait_for_timeout(700); await shot('rl2')
        assert 'Wapella' in await pg.inner_text('#fp-remlabel') and 'No one found' in await pg.inner_text('#fp-mem')
        await pg.click('#fp button[type=submit]'); await pg.wait_for_selector('#fp-err:not([hidden])'); assert 'how you know' in await pg.inner_text('#fp-err'); assert not [x for x in calls if x[0] in ('add', 'PATCH family_people')]
        # someone found and picked: nothing is sent
        found.append({'id': 'c9', 'town': 'wapella-sk', 'name': 'John Smith', 'birth_date_label': '1880', 'death_date_label': '1950'})
        await pg.fill('#fp-memq', 'John Sm'); await pg.wait_for_timeout(500); await pg.select_option('#fp-mem', 'c9'); assert not await pg.is_visible('#fp-rembox'); await pg.select_option('#fp-mem', ''); assert await pg.is_visible('#fp-remsrc')
        await pg.fill('#fp-remsrc', 'My grandfather'); await pg.fill('#fp-remcem', 'Hill Cemetery'); await shot('rl3'); await pg.click('#fp button[type=submit]'); await pg.wait_for_selector('#ft-note .ft-note')
        assert 'Sent' in await pg.inner_text('#ft-note'); await shot('rl4')
        assert [x[1] for x in calls if x[0] == 'add'] == [{'p_person': 'p1', 'p_town': 'wapella-sk', 'p_source': 'My grandfather', 'p_relationship': None, 'p_cemetery': 'Hill Cemetery'}], calls
        # waiting: editing the person again must not drop the link
        await pg.click('[data-pid="p1"]'); await pg.wait_for_selector('#fm'); assert 'waiting for approval' in await pg.inner_text('#fm') and await pg.locator('#fm-rem').count() == 0
        await pg.click('#fm-edit'); await pg.wait_for_selector('#fp'); await pg.wait_for_timeout(100); assert not await pg.is_visible('#fp-rembox'); await pg.fill('#fp-memq', 'zz'); await pg.wait_for_timeout(500); calls.clear()
        await pg.click('#fp button[type=submit]'); await pg.wait_for_timeout(500); up = [x[1] for x in calls if x[0] == 'PATCH family_people']; assert up and 'memorial_id' not in up[0] and not [x for x in calls if x[0] == 'add'], calls
        # ---- the form: a town with no cemetery, then one with
        for slug in ('NOCEM', 'wapella-sk'):
            s = slug if slug != 'NOCEM' else os.environ.get('NOCEM', 'whitewood-sk')
            await pg.goto(BASE + f'/{s}/remembrance/add'); await pg.wait_for_selector('#mf-name'); calls.clear()
            if await pg.locator('#mf-cem').count(): 
                assert not await pg.is_visible('#mf-cemname'); await pg.select_option('#mf-cem', '__other')
            print(s, 'cemetery list:', await pg.locator('#mf-cem').count()); await pg.locator('#mf-cemname').scroll_into_view_if_needed(); await shot('form-' + s)
            for k, v in {'name': 'Q', 'cemname': 'Old Hill', 'src': 'x', 'sname': 'A', 'email': 'a@b.ca'}.items(): await pg.fill('#mf-' + k, v)
            await pg.click('[data-tt-memform] button[type=submit]'); await pg.wait_for_selector('#mf-done .rm-ok'); r = [x[1] for x in calls if x[0] == 'submit'][0]; assert r['p_cemetery_name'] == 'Old Hill' and r['p_cemetery_id'] == '', r
        # ---- admin
        await pg.goto(BASE + '/#admin'); await pg.wait_for_selector('[data-ttgo=matches]'); await pg.click('[data-ttgo=matches]'); await pg.wait_for_selector('[data-fam]'); assert await pg.locator('[data-fam]').count() == 2
        await pg.locator('[data-fam]').first.scroll_into_view_if_needed(); await shot('adm1'); calls.clear()
        await pg.locator('[data-tt=mm-ask]').first.click(); assert not calls, 'asks first'; assert 'also approves' in await pg.locator('.tt-msg').first.inner_text(); await shot('adm2')
        await pg.click('[data-tt=mm-yes]'); await pg.wait_for_selector('.tt-msg.ok'); assert calls == [('match-merge', {'action': 'match-merge', 'family': 'm-1', 'record': 'c1'})], calls; assert await pg.locator('[data-fam]').count() == 1
        await pg.click('[data-tt=mm-load]'); await pg.wait_for_function("document.querySelectorAll('[data-fam]').length===2"); calls.clear(); await pg.locator('[data-tt=mm-no]').nth(1).click(); await pg.wait_for_selector('.tt-msg.ok'); assert calls[0][1]['record'] == 'c2'
        assert await pg.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'no sideways scroll'
        assert not errs, errs; print('ALL PASSED'); await b.close()
asyncio.run(main())
