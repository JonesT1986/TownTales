"""Everything you can press shows the pointing hand, never the typing cursor. Needs: node test/server.js 3000, and SBJS=path to supabase.js.
Run: SBJS=... python3 test/browser/pointer.py"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import make_route, BASE
from playwright.async_api import async_playwright
FIND = r"""() => { const L = EventTarget.prototype.__p || new WeakSet(), out = {};
  document.querySelectorAll('body *').forEach(e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return;
    const typed = e.matches('textarea,input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]),[contenteditable]');
    const press = e.matches('a[href],button,summary,select,[role=button],[onclick],input[type=checkbox],input[type=radio]') || e.onclick || L.has(e);
    if (!press || typed || e.disabled || e.matches('nav,form,section,main,body,div#view')) return;
    const c = getComputedStyle(e).cursor; if (['auto','text','default'].includes(c)) out[e.tagName + '.' + String(e.className.baseVal ?? e.className).slice(0, 40) + ' "' + (e.textContent || '').trim().slice(0, 30) + '"'] = c; });
  return out; }"""
SPY = r"""EventTarget.prototype.__p = new WeakSet(); const a = EventTarget.prototype.addEventListener;
EventTarget.prototype.addEventListener = function (t, ...r) { if (t === 'click' && this instanceof Element) EventTarget.prototype.__p.add(this); return a.call(this, t, ...r); };"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox']); base = make_route(); bad = {}
        async def route(r):
            if 'supabase-js' in r.request.url: return await r.fulfill(status=200, content_type='application/javascript', body=open(os.environ['SBJS'], encoding='utf8').read(), headers={'access-control-allow-origin': '*'})
            return await base(r)
        for w in (390, 1280):
            c = await b.new_context(viewport={'width': w, 'height': 850}); await c.route('**/*', route); await c.add_init_script(SPY); pg = await c.new_page()
            for path in ('/', '/wapella-sk', '/wapella-sk/remembrance', '/wapella-sk/remembrance/wap-0002', '/#upload', '/#families', '/#fam-new', '/#fam-login', '/#towns', '/#about', '/#corrections', '/#donate', '/books', '/help', '/share-a-book', '/saskatchewan'):
                await pg.goto('about:blank'); await pg.goto(BASE + path); await pg.wait_for_timeout(900)
                if w == 390 and await pg.locator('.tt-menu').count(): await pg.evaluate("document.querySelector('.tt-menu').click()")
                await pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); await pg.wait_for_timeout(150)
                for k, v in (await pg.evaluate(FIND)).items(): bad.setdefault(k, (v, w, path))
        for k, v in bad.items(): print(k, v)
        assert not bad, f'{len(bad)} things you can press have the wrong cursor'
        await b.close(); print('pointer: all checks passed')
asyncio.run(main())
