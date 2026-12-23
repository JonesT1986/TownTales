"""Admin: five groups, Today opens the right queue. Needs: node test/server.js 3000. Run: python3 test/browser/admin_groups.py [shots folder]"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
def fn(u, b):
    a = b.get('action') or u.split('/')[-1]
    if a == 'today': return {'rows': [{'key': k, 'label': l, 'tab': t, 'n': n} for k, l, t, n in [('uploads', 'Uploads waiting for you', 'queue', 2), ('memphotos', 'Memorial photos waiting', '', 1), ('honour', 'Honour Pages waiting', '', 1), ('orders', 'Book orders to print or send', 'orders', 1), ('books', 'History books sent in', '', 1), ('trees', 'Family trees started this week', 'trees', 0)]]}
    if a == 'orders': return {'orders': []}
    if a == 'trees': return {'trees': []}
    return {'items': [], 'reports': [], 'settings': {}, 'honour': [], 'photos': [], 'rows': [], 'books': [], 'people': [], 'links': [], 'uploads': []}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); log = []
        await c.route('**/*', make_route(fn, log)); await c.add_init_script("sessionStorage.setItem('tt-admin','k')")
        pg = await c.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE + '/#admin'); await pg.wait_for_selector('#ttg-bar'); await pg.wait_for_selector('[data-ttgo]'); await pg.wait_for_timeout(500)
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/adm.png', full_page=True)
        vis = lambda: pg.evaluate("[...document.querySelectorAll('#tt-wait,.tt-qg,#tt-links,#tt-donors-adm,#tt-cbooks-adm')].filter(e=>e.offsetParent).map(e=>(e.querySelector('h2,h3')||{}).textContent)")
        tabs = lambda: pg.evaluate("[...document.querySelectorAll('.tabs [data-t]')].filter(e=>e.offsetParent).map(e=>e.dataset.t)")
        assert await tabs() == ['today', 'queue', 'reports'], await tabs()
        assert await vis() == ['Archive review'], await vis()
        assert not await pg.is_visible('#adm-key'), 'log-in box folded'
        heads = await pg.evaluate("[...document.querySelectorAll('#view .qitem h3')].map(e=>e.textContent)")
        assert 'Book orders' in heads[0] and 'Honour Pages' in heads[1], heads
        assert 'Look further down' not in await pg.inner_text('#view')
        want = {'sales': ['Honour Pages', 'Community books', 'Donors'], 'families': ['Remembrance review'], 'towns': ['Waiting on books', 'Other'], 'tools': ['AI reader', 'Read links with AI']}
        for g, w in want.items():
            await pg.click(f'[data-ttg="{g}"]'); await pg.wait_for_timeout(500); v = await vis(); assert sorted(v) == sorted(w), (g, v)
            if SHOTS: await pg.screenshot(path=f'{SHOTS}/adm-{g}.png', full_page=True)
        for key, call, grp in [('honour', 'honour-queue', 'sales'), ('memphotos', None, 'families'), ('books', None, 'towns')]:
            await pg.click('[data-ttg="today"]'); await pg.wait_for_selector(f'[data-ttgo="{key}"]'); n = len(log); await pg.click(f'[data-ttgo="{key}"]'); await pg.wait_for_timeout(700)
            assert await pg.get_attribute('#ttg-bar [aria-current]', 'data-ttg') == grp and len(log) > n, (key, log[n:])
            if call: assert call in [x[0] for x in log[n:]], log[n:]
        await pg.click('[data-ttg="tools"]'); await pg.wait_for_timeout(200); await pg.click('.tabs [data-t="api"]'); assert await pg.get_attribute('#ttg-bar [aria-current]', 'data-ttg') == 'tools'
        assert not errs, errs
        await b.close(); print('admin groups: all checks passed')
asyncio.run(main())
