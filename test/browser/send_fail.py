"""Every visitor form must say so when a send fails, and log it without the visitor's email.
Needs: node test/server.js 3000. Run: python3 test/browser/send_fail.py"""
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import make_route, BASE
from playwright.async_api import async_playwright
MSG = "That didn't send. Please try again or email towntalesinfo@gmail.com"
EMAIL = 'tt-test@example.com'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
PIC = """async (sel) => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; c.getContext('2d').fillRect(0,0,300,200);
  const b = await new Promise(r => c.toBlob(r, 'image/jpeg')); const d = new DataTransfer(); d.items.add(new File([b], 'IMG_0001.jpg', { type: 'image/jpeg' }));
  const i = document.querySelector(sel); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }"""
async def upload(pg):
    await pg.goto(BASE + '/wapella-sk#upload'); await pg.wait_for_selector('#u-go'); await pg.wait_for_timeout(800)
    await pg.evaluate(PIC, '#file1'); await pg.fill('#title1', 'Test'); await pg.check('[name=own1][value=own]'); await pg.fill('#u-email', EMAIL); await pg.check('[data-form=upload] [name=rights]'); await pg.wait_for_timeout(500)
    await pg.click('#u-go'); return '#u-err'
async def fix(pg):
    await pg.goto(BASE + '/wapella-sk'); await pg.click('.tt-fix-btn'); await pg.locator('form.tt-report input[type=radio]').first.check()
    await pg.fill('form.tt-report [name=email]', EMAIL); await pg.click('form.tt-report [type=submit]'); return '.tt-r-msg'
async def clipping(pg):
    await pg.goto(BASE + '/wapella-sk#t-wapella-sk/archive'); await pg.wait_for_selector('#cl-file', state='attached'); await pg.evaluate(PIC, '#cl-file')
    await pg.evaluate("e => { const f = document.querySelector('[data-tt-clipform]'); f.elements.email.value = e; f.requestSubmit(); }", EMAIL); return '#cl-err'
async def memorial(pg, photo):
    await pg.goto(BASE + '/wapella-sk/remembrance/wap-0002'); await pg.wait_for_selector('[data-tt-mempage][data-wired]', state='attached')
    if photo: await pg.evaluate(PIC, '[data-tt-mempage] [name=file]')
    await pg.evaluate("""([e, story]) => { const f = document.querySelector('[data-tt-mempage]').elements; if (story) f.bio.value = 'A test biography that is long enough to pass the eighty character minimum on this form.';
      f.name.value = 'Test'; f.email.value = e; f.ok.checked = true; document.querySelector('[data-tt-mempage]').requestSubmit(); }""", [EMAIL, not photo]); return '#cp-err'
async def book(pg):
    await pg.goto(BASE + '/share-a-book?town=wapella-sk'); await pg.wait_for_selector('[data-tt-bookupload][data-wired]'); await pg.evaluate(PIC, '#bk-files')
    await pg.fill('#bk-title', 'Test'); await pg.fill('#bk-name', 'Test'); await pg.fill('#bk-email', EMAIL); await pg.click('[data-tt-bookupload] [type=submit]'); return '#bk-err'
async def addtown(pg):
    await pg.goto(BASE + '/#addtown'); await pg.wait_for_selector('[data-form=addtown]')
    await pg.evaluate("e => { const f = document.querySelector('[data-form=addtown]').elements; f.name.value = 'Test Siding'; f.you.value = 'Test'; f.email.value = e; }", EMAIL)
    await pg.click('[data-form=addtown] [type=submit]'); return '#at-err'
async def memory(pg):
    await pg.goto(BASE + '/wapella-sk'); await pg.wait_for_selector('.tx form [name=body]'); await pg.wait_for_timeout(3200)
    await pg.evaluate("""e => { const f = [...document.querySelectorAll('.tx form')].find(x => x.elements.body); f.elements.body.value = 'A memory for the test'; f.elements.email.value = e; f.elements.rights.checked = true;
      f.elements.hp_site.value = 'filled in by the browser'; f.querySelector('.err').id = 'mem-err'; f.requestSubmit(); }""", EMAIL); return '#mem-err'
FORMS = [('Share history', upload, '/storage/v1/object/uploads/'), ('Fix this page', fix, '/rest/v1/reports'), ('Clipping', clipping, '/rpc/submit_clipping'),
         ('Memorial photo', lambda p: memorial(p, True), '/storage/v1/object/honour/'), ('Memorial story', lambda p: memorial(p, False), '/rpc/submit_memorial_page'),
         ('Share a book, no page arrives', book, '/storage/v1/object/book-pages/'), ('Add your town', addtown, '/rest/v1/towns'), ('Memory question', memory, '/rest/v1/items')]
async def main():
    bad = 0
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
        for how in ('server error', 'no signal', 'stalled'):
            for name, run, target in FORMS:
                if how == 'stalled' and name != 'Share history': continue
                c = await b.new_context(viewport={'width': 390, 'height': 844}); base = make_route(); logs = []
                async def route(r):
                    u, m = r.request.url, r.request.method
                    if 'supabase.co' in u and m == 'OPTIONS': return await r.fulfill(status=200, headers=CORS)
                    if 'log_upload_error' in u: logs.append(r.request.post_data); return await r.fulfill(status=204, headers=CORS)
                    if 'start_book_upload' in u: return await r.fulfill(status=200, headers=CORS, content_type='application/json', body='{"ok":true,"id":"x"}')
                    if '/storage/' in u and target not in u: return await r.fulfill(status=200, headers=CORS, content_type='application/json', body='{}')
                    if m == 'POST' and target in u:
                        if how == 'stalled': return
                        return await (r.abort() if how == 'no signal' else r.fulfill(status=500, headers=CORS, body='boom ' + EMAIL))
                    try: return await base(r)
                    except Exception: return # the page was closed while this was loading
                await c.route('**/*', route); pg = await c.new_page()
                if how == 'stalled': await pg.clock.install()
                try:
                    sel = await run(pg)
                    if how == 'stalled': await pg.wait_for_timeout(500); await pg.clock.fast_forward(301000)
                    await pg.wait_for_function("([s, m]) => (document.querySelector(s) || {}).textContent?.includes(m)", arg=[sel, MSG], timeout=30000)
                    await pg.wait_for_timeout(400)
                    ok = len(logs) >= 1 and EMAIL not in ''.join(logs); why = '' if ok else f'log: {logs}'
                except Exception as e: ok, why = False, str(e).split('\n')[0][:160]
                bad += not ok; print('PASS' if ok else 'FAIL', how, '|', name, why, flush=True); await c.unroute_all(behavior='ignoreErrors'); await c.close()
        await b.close()
    sys.exit(1 if bad else 0)
if __name__ == '__main__': asyncio.run(main())
