// UI test for the admin Orders tab using jsdom and a fake admin-hub. Run: NODE_PATH=/tmp/jd/node_modules node test/hub-orders.cjs
const { JSDOM } = require('jsdom'); const fs = require('fs'); const assert = require('assert');
const dom = new JSDOM('<body><div id="out"></div></body>', { url: 'https://www.towntales.ca/#admin', runScripts: 'outside-only' });
const w = dom.window; w.sessionStorage.setItem('tt-admin', 'k');
const orders = [
  { id: 'a1111111-0000-0000-0000-000000000001', town: 'wapella-sk', edition: 'paperback', copies: 1, pages: 34, buyer_name: 'Pat <b>Smith</b>', email: 'pat@x.ca', phone: '3065551234', paid_at: '2026-12-14T15:00:00Z', confirm_sent_at: '2026-12-14T15:00:05Z', done_at: null, amount_cents: 5798, currency: 'cad', note: '', send_to: null,
    ship: { name: 'Pat Smith', line1: '1 Main St', line2: '', city: 'Wapella', province: 'SK', postal: 'S0G 4Z0', country: 'CA' }, addons: { tree: 't1', tree_title: 'The Nixon Tree', history: 'Nixon', remembrance: { surnames: ['Nixon', 'Graham'], ids: ['a', 'b'], count: 30 } } },
  { id: 'a2222222-0000-0000-0000-000000000002', town: 'langbank-sk', edition: 'digital', copies: 3, pages: 17, buyer_name: 'Lee', email: 'lee@x.ca', phone: null, paid_at: '2026-12-14T16:00:00Z', done_at: null, amount_cents: 6497, currency: 'cad', note: 'hi', send_to: ['a@x.ca', 'b@x.ca', 'c@x.ca'], ship: null, addons: { remembrance: { all: true, count: 1304 } } },
  { id: 'a3333333-0000-0000-0000-000000000003', town: 'wapella-sk', edition: 'hardcover', copies: 2, pages: 60, buyer_name: 'Old', email: 'o@x.ca', phone: null, paid_at: '2026-12-01T16:00:00Z', done_at: '2026-12-05T16:00:00Z', amount_cents: 13998, currency: 'cad', note: null, send_to: null, ship: null, addons: null },
];
orders[0].addons.notes_pages = 7;
const calls = [];
w.fetch = (url, init) => { const b = JSON.parse(init.body); calls.push(b); calls.key = init.headers['x-admin-key'];
  const out = b.action === 'orders' ? { orders: JSON.parse(JSON.stringify(orders)) } : b.action === 'order-done' ? { order: { ...orders.find(o => o.id === b.id), done_at: b.done ? 'now' : null, note: b.note ?? 'x' } } : { rows: [] };
  return Promise.resolve({ ok: true, json: () => Promise.resolve(out) }); };
let routed = 0, html = '';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = { P: { admin: () => '<div class="tabs" role="tablist"><button role="tab" data-t="towns">Towns</button></div>' }, A: {}, esc, LIVE: true, at: 'orders', route: () => { routed++; html = T.A.orders(); w.document.getElementById('out').innerHTML = html; } };
w.TTapp = T;
w.eval(fs.readFileSync('towntales-hub.js', 'utf8'));
const tick = () => new Promise(r => setTimeout(r, 20));
(async () => {
  const tabs = T.P.admin(); assert(/data-t="orders"/.test(tabs), 'Orders tab exists'); assert(tabs.indexOf('data-t="today"') < tabs.indexOf('data-t="orders"') && tabs.indexOf('data-t="orders"') < tabs.indexOf('data-t="people"'));
  T.route(); assert(/Loading/.test(html)); await tick();
  const d = w.document.getElementById('out'); const text = d.textContent;
  assert.equal(calls[0].action, 'orders'); assert.equal(calls.key, 'k');
  assert(/To do \(2\)/.test(text) && /Done \(latest 1\)/.test(text), 'counts');
  assert(/Paperback/.test(text) && /Digital \(PDF\)/.test(text) && /× 3/.test(text) && /Hardcover × 2/.test(text));
  assert(/The Nixon Tree/.test(text) && /the Nixon family/.test(text) && /30 names \(surnames Nixon, Graham; 2 picked one by one\)/.test(text) && /1,304 names \(all the names\)/.test(text));
  assert(/Notes and Memories pages: 7 lined pages added to reach the 24-page minimum/.test(text), 'notes pages show on the order card');
  assert(/Email the PDF to \(3\)/.test(text) && /c@x\.ca/.test(text));
  assert(/1 Main St/.test(text) && /S0G 4Z0/.test(text) && /Phone 3065551234/.test(text) && /\$57\.98 CAD/.test(text));
  assert(!d.querySelector('b b') && !/<b>Smith/.test(d.innerHTML), 'buyer name is escaped'); assert(/Pat <b>Smith<\/b>/.test(text), 'shows literal text, not HTML');
  assert(/Confirmation email sent to the buyer/.test(text) && /No confirmation email was sent/.test(text), 'email status shown');
  // Mark done
  const btn = d.querySelector('[data-hub="o-done"][data-id="a1111111-0000-0000-0000-000000000001"]'); assert.equal(btn.textContent, 'Mark as done');
  btn.click(); await tick();
  const c = calls.find(x => x.action === 'order-done'); assert.equal(c.id, 'a1111111-0000-0000-0000-000000000001'); assert.strictEqual(c.done, true);
  assert(/To do \(1\)/.test(w.document.getElementById('out').textContent) && /Done \(latest 2\)/.test(w.document.getElementById('out').textContent) , 'moved to done');
  assert(/The Nixon Tree/.test(w.document.getElementById('out').textContent), 'tree name kept after update');
  // Move back
  w.document.querySelector('[data-hub="o-done"][data-v="0"]').click(); await tick();
  assert.strictEqual(calls.filter(x => x.action === 'order-done').pop().done, false);
  // Save note
  w.document.getElementById('on-a2222222-0000-0000-0000-000000000002').value = 'mailed Dec 15';
  w.document.querySelector('[data-hub="o-note"][data-id="a2222222-0000-0000-0000-000000000002"]').click(); await tick();
  const nc = calls.filter(x => x.action === 'order-done').pop(); assert.equal(nc.note, 'mailed Dec 15'); assert(!('done' in nc));
  // Copy address
  let copied = ''; w.navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
  w.document.querySelector('[data-hub="o-copy"]').click(); await tick();
  assert.equal(copied, 'Pat Smith\n1 Main St\nWapella SK S0G 4Z0\nCA\nPhone 3065551234');
  console.log('hub Orders tab: all checks passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
