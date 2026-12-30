"""Cemetery page -> "Is this your family?" -> a family tree, for visitors, for people who already have a tree, and for far-back ancestors.
Needs: node test/server.js 3000, and SBJS=path to supabase.js. Run: SBJS=... python3 test/browser/cemetery_tree.py [shots folder]"""
import asyncio, json, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import make_route, BASE
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); SHOTS = sys.argv[1] if len(sys.argv) > 1 else ''
USER = {'id': 'u1', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'a@b.ca'}
SESSION = {'access_token': 'x.eyJleHAiOjQxMDI0NDQ4MDB9.x', 'token_type': 'bearer', 'expires_in': 9e8, 'expires_at': 4102444800, 'refresh_token': 'r', 'user': USER}
MEM = {'id': 'wap-0001', 'town': 'wapella-sk', 'name': 'Henderson, Mary Ann', 'maiden_name': 'Kerr', 'birth_date_label': 'about 1840', 'death_date_label': '1911'}
PAGE = r"""
const mode = process.argv[1], M = { id: 'wap-0001', town: 'wapella-sk', name: mode === 'baby' ? 'Baby Henderson' : 'Mary Ann Henderson', birth_date_label: '1840', death_date_label: '1911', cemetery_id: 'c', status: 'published' };
const j = (v) => Promise.resolve(new Response(JSON.stringify(v), { status: 200 }));
global.fetch = (u) => { const p = decodeURIComponent(String(u).split('/rest/v1/')[1] || '');
  if (p.startsWith('towns?')) return j([{ slug: 'wapella-sk', name: 'Wapella', prov: 'SK' }]);
  if (p.startsWith('cemeteries?')) return j([{ id: 'c', town: 'wapella-sk', name: 'Wapella Cemetery' }]);
  if (p.startsWith('memorials?id=eq.')) return j([M]);
  if (p.startsWith('rpc/memorial_trees') && mode === 'tree') return j([{ memorial_id: M.id, slug: 'hendersons', title: 'The Henderson family', owner_name: 'Ann' }]);
  return j([]); };
const res = { setHeader() {}, end(b) { process.stdout.write(b); } };
require('./api/remembrance')({ url: '/api/remembrance?slug=wapella-sk&id=wap-0001', headers: {} }, res);
"""
def page(mode): return subprocess.run(['node', '-e', PAGE, mode], cwd=os.path.join(HERE, '..', '..'), capture_output=True, text=True, check=True).stdout
async def main():
    baby = page('baby'); assert 'Start my tree with them' in baby and 'tree with Baby' not in baby
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox']); base = make_route(); calls = []; errs = []; there = [False]; fail = [False]; live = [None]; people = [[]]
        async def route(r):
            u = r.request.url; m = r.request.method
            async def js(v, s=200): await r.fulfill(status=s, content_type='application/json', body=json.dumps(v), headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'})
            if 'supabase-js' in u: return await r.fulfill(status=200, content_type='application/javascript', body=open(os.environ['SBJS'], encoding='utf8').read(), headers={'access-control-allow-origin': '*'})
            if m == 'OPTIONS': return await js({})
            if u.endswith('/remembrance/wap-0001'): return await r.fulfill(content_type='text/html', body=page('none'))
            if u.endswith('/remembrance/wap-tree'): return await r.fulfill(content_type='text/html', body=page('tree'))
            if '/auth/v1/' in u: return await js(USER)
            if 'rpc/family_mine' in u: return await js([{'slug': 'my-tree', 'title': 'My <b>tree</b>', 'status': 'published', 'updated_at': '2026-12-01'}])
            if 'rpc/family_get' in u: return await js({'id': 't1', 'slug': 'my-tree', 'title': 'My tree', 'surname': 'Henderson', 'intro': '', 'owner_name': '', 'status': 'published', 'mine': True, 'root': None, 'pos': {}, 'towns': [], 'people': [{'id': 'p1', 'given': 'Mary Ann', 'surname': 'Henderson', 'memorial': {'id': 'wap-0001', 'town': 'wapella-sk'}}] if there[0] else people[0], 'unions': []})
            if 'rpc/memorial_trees' in u: return await js(live[0]) if live[0] is not None else await js({'message': 'no'}, 500)
            if '/rest/v1/family_' in u and m in ('POST', 'PATCH'):
                if fail[0]: return await js({'message': 'no'}, 500)
                calls.append((u.split('/rest/v1/')[1].split('?')[0], json.loads(r.request.post_data))); return await js({'id': f'id{len(calls)}', 'slug': 'x'}, 201)
            if '/rpc/' in u and 'family' in u: return await js([])
            if '/memorials' in u and 'id=eq.wap-0001' in u: return await js(MEM)
            return await base(r)
        async def ctx(user):
            c = await b.new_context(viewport={'width': 390, 'height': 844}); await c.route('**/*', route)
            pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
            if user:
                await pg.goto(BASE + '/#families'); await pg.wait_for_timeout(800)
                await pg.evaluate("s=>localStorage.setItem('sb-zpqwrzsgpwwjrlbnfynn-auth-token',s)", json.dumps(SESSION))
            return pg
        async def shot(pg, n):
            if SHOTS: await pg.screenshot(path=f'{SHOTS}/{n}.png')
        pg = await ctx(False)
        # the box is on the first phone screen, and nothing sticks out sideways
        for path, name in (('wap-0001', 'cem1'), ('wap-tree', 'cem2')):
            await pg.goto(BASE + '/wapella-sk/remembrance/' + path); await pg.wait_for_selector('.rm-tree'); await pg.wait_for_timeout(500); await shot(pg, name)
            assert await pg.locator('.rm-tree').count() == 1
            assert await pg.evaluate("document.querySelector('.rm-tree').getBoundingClientRect().top < 700 && document.documentElement.scrollWidth <= 390")
        assert await pg.locator('.rm-tree a[href="/#fam-hendersons"]').count() == 1
        # a visitor: far back in the family
        await pg.goto(BASE + '/wapella-sk/remembrance/wap-0001'); await pg.click('.rm-tree .btn'); await pg.wait_for_selector('#fs-mem'); await pg.wait_for_timeout(300); await shot(pg, 'cem3')
        assert await pg.locator('#fs-own').count() == 0
        await pg.click('[data-who="down"]'); await pg.wait_for_function("document.querySelector('#fs-g') && !document.querySelector('#fs-mem')"); await pg.wait_for_timeout(300); await shot(pg, 'cem4')
        assert await pg.input_value('#fs-g') == 'Mary Ann' and await pg.input_value('#fs-s') == 'Henderson', 'surname-first records are read the right way round'
        assert 'oldest relative' in await pg.inner_text('[data-seat=""]')
        # someone with a tree
        pg = await ctx(True); start = BASE + '/#fam-new~wapella-sk~wap-0001'
        await pg.goto(start); await pg.reload(); await pg.wait_for_selector('#fs-own'); await pg.wait_for_timeout(300); await shot(pg, 'cem5')
        assert '<b>tree</b>' in await pg.inner_text('[data-own]')
        fail[0] = True; await pg.click('[data-own]'); await pg.wait_for_selector('#fs-own .fam-err:not([hidden])'); assert await pg.is_enabled('[data-own]') and not calls
        fail[0] = False; await pg.click('[data-own]'); await pg.wait_for_function("location.hash==='#fam-edit-my-tree'"); await pg.wait_for_timeout(500); await shot(pg, 'cem6')
        rows = [x[1] for x in calls if x[0] == 'family_people']; assert len(rows) == 1, calls
        p = rows[0]; assert (p['tree'], p['given'], p['surname'], p['maiden'], p['living'], p['memorial_id'], p['town'], p['born_year'], p['died_year']) == ('t1', 'Mary Ann', 'Henderson', 'Kerr', False, 'wap-0001', 'wapella-sk', 1840, 1911), p
        there[0] = True; calls.clear(); await pg.goto(start); await pg.reload(); await pg.wait_for_selector('#fs-own'); await pg.click('[data-own]')
        await pg.wait_for_function("location.hash==='#fam-edit-my-tree'"); assert not calls, 'never added twice'
        # a grave added to a tree with people in it: asked how they're related, and joined
        there[0] = False; people[0] = [{'id': 'p1', 'given': 'Robert', 'surname': 'Henderson', 'living': True}, {'id': 'p2', 'given': 'James', 'surname': 'Henderson', 'living': False, 'born_year': 1870, 'parent1': None, 'parent2': None}]
        async def again():
            calls.clear(); await pg.goto(start); await pg.reload(); await pg.wait_for_selector('#fs-own'); await pg.click('[data-own]'); await pg.wait_for_timeout(600); await pg.wait_for_selector('#fo-rel',timeout=3000)
        await again(); await shot(pg, 'cem7'); assert not calls and await pg.evaluate('document.documentElement.scrollWidth') == 390
        await pg.click('#fs-own button[type=submit]'); assert 'both lists' in await pg.inner_text('#fs-own .fam-err') and not calls
        await pg.select_option('#fo-rel', 'sibling'); await pg.select_option('#fo-who', 'p2'); await pg.click('#fs-own button[type=submit]'); assert 'through their parents' in await pg.inner_text('#fs-own .fam-err') and not calls
        await pg.select_option('#fo-rel', 'parent'); await pg.select_option('#fo-who', 'p1'); await pg.click('#fs-own button[type=submit]'); assert 'Robert Henderson is marked as living' in await pg.inner_text('#fs-own .fam-err') and not calls
        await pg.select_option('#fo-who', 'p2'); await pg.click('#fs-own button[type=submit]'); await pg.wait_for_function("location.hash==='#fam-edit-my-tree'")
        assert [x[0] for x in calls] == ['family_people', 'family_people'] and calls[1][1] == {'parent1': 'id1'}, calls
        await again(); await pg.select_option('#fo-rel', 'partner'); await pg.select_option('#fo-who', 'p2'); await pg.click('#fs-own button[type=submit]'); await pg.wait_for_function("location.hash==='#fam-edit-my-tree'")
        assert calls[1] == ('family_unions', {'tree': 't1', 'a': 'p2', 'b': 'id1', 'label': ''}), calls
        await again(); await pg.click('#fo-skip'); await pg.wait_for_function("location.hash==='#fam-edit-my-tree'"); assert len(calls) == 1 and 'parent1' not in calls[0][1]
        # an old saved copy of the grave page catches up by itself, both ways, signed out
        v = await ctx(False); live[0] = [{'memorial_id': 'wap-0001', 'slug': 'new-one', 'title': 'The <i>New</i> family', 'owner_name': 'Ann'}]
        await v.goto(BASE + '/wapella-sk/remembrance/wap-0001'); await v.wait_for_selector('.rm-tree a[href="/#fam-new-one"]'); assert 'The <i>New</i> family' in await v.inner_text('.rm-tree') and 'built by Ann' in await v.inner_text('.rm-tree')
        live[0] = []; await v.goto(BASE + '/wapella-sk/remembrance/wap-tree'); await v.wait_for_selector('.rm-tree a.btn'); assert 'hendersons' not in await v.inner_html('.rm-tree'); await v.click('.rm-tree a.btn'); await v.wait_for_selector('#fs-mem')
        assert not errs, errs
        await b.close(); print('cemetery page to family tree: all checks passed')
asyncio.run(main())
