// Checks that after "Continue to payment" the add-ons lock, and "Change my add-ons" unlocks and hides the pay step.
// Run: NODE_PATH=/tmp/jd/node_modules node test/addons-lock.cjs [rendered-page.html]
const fs = require('fs'), assert = require('assert');
const { JSDOM } = require('jsdom');
const path = require('path'), Module = require('module');
const gf = path.join(__dirname, '../api/_goals.js'); const gm = new Module(gf, null); gm.filename = gf; gm.paths = Module._nodeModulePaths(path.dirname(gf));
gm._compile(fs.readFileSync(gf, 'utf8') + '\nmodule.exports.__t = { oneCheckout };', gf);
const ed = (key, name, price, c) => ({ key, name, price });
const file = process.argv[2] || '/tmp/tt-out/book-request.html';
const html = fs.readFileSync(file, 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://www.towntales.ca/x/book', pretendToBeVisual: true,
  beforeParse(w) { w.Element.prototype.scrollIntoView = () => {}; w.fetch = () => Promise.resolve({ json: () => Promise.resolve({ ok: true, id: 'acc-1' }) }); } });
const d = dom.window.document, f = d.getElementById('gl-acc');
const tick = (el, v) => { el.checked = v; el.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
(async () => {
  if (process.env.ONEFLOW) { d.getElementById('gl-buy').outerHTML = gm.exports.__t.oneCheckout([ed('digital', 'Digital edition', '$19.99')], 17).replace('class="gl-ed"', 'class="gl-ed"').replace('name="gl-ed" value="digital"', 'name="gl-ed" value="digital" data-c="1999" data-n="Digital edition"'); }
  f.elements.name.value = 'T'; f.elements.email.value = 't@example.com'; tick(f.elements.ok, true);
  f.dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true }));
  await new Promise((r) => setTimeout(r, 50));
  const box = d.getElementById('gl-buy'), go = f.querySelector('.gl-go'), chg = d.getElementById('gl-chg');
  assert(!box.hidden, 'pay step shown after Continue');
  assert(go.hidden && !chg.hidden, 'Continue hidden, Change button shown');
  assert([...f.elements].filter((e) => e.id !== 'gl-chg').every((e) => e.disabled), 'every form field is locked');
  chg.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
  assert(box.hidden, 'pay step hidden after Change');
  assert(!go.hidden && chg.hidden, 'Continue back, Change hidden');
  assert([...f.elements].every((e) => !e.disabled), 'every form field unlocked again');
  assert(/press Continue to payment again/.test(d.getElementById('gl-msg').textContent), 'message tells them what to do');
  console.log('add-ons lock: all checks passed');
})().catch((e) => { console.error(e.message); process.exit(1); });
