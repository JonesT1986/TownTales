"""Phone menu, share form and the Fix button. Needs: node test/server.js 3000. Run: python3 test/browser/phone_menu.py [shots folder]"""
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
S = sys.argv[1] if len(sys.argv) > 1 else None
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        c = await b.new_context(viewport={'width': 390, 'height': 844}); await c.route('**/*', make_route()); errs = []
        for path in ['/', '/books']:
            pg = await c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); await pg.goto(BASE + path); await pg.wait_for_timeout(1500)
            assert not await pg.is_visible('nav.main'); 
            if S: await pg.screenshot(path=f'{S}/menu{len(path)}.png')
            await pg.click('.tt-menu'); assert await pg.is_visible('nav.main') and await pg.inner_text('.tt-menu') == 'Close'
            assert await pg.evaluate('document.documentElement.scrollWidth') == 390
            if S: await pg.screenshot(path=f'{S}/menuo{len(path)}.png')
            assert await pg.evaluate("getComputedStyle(document.querySelector('.tt-fix-btn')).position") == 'static'
            if path == '/':
                assert not await pg.is_visible('#tt-bulletin') and await pg.is_visible('#tt-notice'), 'one banner'
                await pg.click('nav.main a[href="#upload"]'); await pg.wait_for_selector('.up-more'); assert not await pg.is_visible('nav.main')
                assert not await pg.is_visible('input[name=who1]') and await pg.is_checked('input[name=who1][value=family]') and await pg.is_checked('input[name=tl1][value=timeline]')
                await pg.click('.up-more summary'); assert await pg.is_visible('input[name=who1]')
        c = await b.new_context(viewport={'width': 1200, 'height': 844}); await c.route('**/*', make_route()); pg = await c.new_page(); await pg.goto(BASE); await pg.wait_for_timeout(800)
        assert await pg.is_visible('nav.main') and not await pg.is_visible('.tt-menu')
        assert not errs, errs; await b.close(); print('phone menu: all checks passed')
asyncio.run(main())
