// Hardcover-with-notes-pages option for books under 24 pages. No network. Run: node test/notes-pages.cjs
const assert = require('assert');
process.env.STRIPE_SECRET_KEY = 'sk_test_abc123';
process.env.BOOK_DIGITAL_LINK = 'https://buy.stripe.com/dig'; process.env.BOOK_DIGITAL_PRICE = '$19.99';
process.env.BOOK_HARDCOVER_LINK = 'https://buy.stripe.com/hc'; process.env.BOOK_HARDCOVER_PRICE = '$69.99';
process.env.BOOK_PAPERBACK_LINK = 'https://buy.stripe.com/pb'; process.env.BOOK_PAPERBACK_PRICE = '$44.99';
const goals = require('../api/_goals');
let have = 17; goals.progressFor = async () => ({ levels: [{ have }] });
const sent = [];
global.fetch = async (url, opt) => {
  url = String(url); const ok = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b) });
  if (url.includes('/rpc/accept_for_checkout')) return ok({ town: 'langbank-sk', email: 'a@b.ca', pages: have, digital_emails: [], addons: {} });
  if (url.includes('/rest/v1/towns')) return ok([{ slug: 'langbank-sk', name: 'Langbank' }]);
  if (url.includes('api.stripe.com/v1/checkout/sessions')) { sent.push(new URLSearchParams(opt.body)); return ok({ url: 'https://checkout.stripe.com/c/pay/x' }); }
  return ok([]);
};
const book = require('../api/_book');
const run = (edition) => new Promise((resolve) => { const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() { resolve(this); } };
  Promise.resolve(book({ url: `/api/book?checkout=1&a=0b1c2d3e-0000-4000-8000-000000000000&edition=${edition}`, headers: {}, method: 'GET' }, res)).catch((e) => resolve({ err: e })); });
const get = (p, k) => p.get(k);
(async () => {
  // 17 pages: notes edition works, same price, records 7 notes pages
  let r = await run('hardcover-notes');
  assert(/checkout\.stripe\.com/.test(r.headers.Location || ''), 'notes edition goes to Stripe');
  let p = sent.pop();
  assert.equal(get(p, 'metadata[edition]'), 'hardcover'); assert.equal(get(p, 'metadata[notes_pages]'), '7'); assert.equal(get(p, 'metadata[pages]'), '17');
  assert.equal(get(p, 'line_items[0][price_data][unit_amount]'), '6999', 'same hardcover price, no extra fee');
  assert(/7 lined Notes and Memories pages/.test(get(p, 'line_items[0][price_data][product_data][description]')));
  assert.equal(get(p, 'client_reference_id'), 'book_langbank-sk_early_hardcover-notes');
  assert(p.get('shipping_address_collection[allowed_countries][0]') === 'CA', 'asks for a shipping address');
  // plain hardcover still refused under 24 pages
  r = await run('hardcover'); assert(!/checkout\.stripe\.com/.test(r.headers.Location || ''), 'plain hardcover not sold at 17 pages');
  // paperback never offered with notes
  r = await run('paperback-notes'); assert(!/checkout\.stripe\.com/.test(r.headers.Location || ''), 'no paperback with notes');
  // 23 pages: singular wording; 30 pages: still hardcover-notes; 24 pages: no notes option
  have = 23; r = await run('hardcover-notes'); p = sent.pop(); assert.equal(get(p, 'metadata[notes_pages]'), '1');
  have = 24; r = await run('hardcover-notes'); assert(!/checkout\.stripe\.com/.test(r.headers.Location || ''), 'no notes edition at 24+ pages');
  r = await run('hardcover'); assert(/checkout\.stripe\.com/.test(r.headers.Location || ''), 'plain hardcover at 24 pages'); p = sent.pop(); assert(!p.get('metadata[notes_pages]'));
  // digital unaffected
  have = 17; r = await run('digital'); p = sent.pop(); assert(!p.get('metadata[notes_pages]'));
  // order form text
  const m = require('module'); const fs = require('fs'), path = require('path');
  const gf = path.join(__dirname, '../api/_goals.js'); const gm = new m(gf, null); gm.filename = gf; gm.paths = m._nodeModulePaths(path.dirname(gf));
  gm._compile(fs.readFileSync(gf, 'utf8') + '\nmodule.exports.__t = { printNote, oneCheckout };', gf);
  const { printNote, oneCheckout } = gm.exports.__t;
  const eds = [{ key: 'hardcover-notes', base: 'hardcover', notes: 7, name: 'Hardcover with 7 notes pages', price: '$69.99' }, { key: 'digital', name: 'Digital edition', price: '$19.99' }];
  const t = printNote(17, eds).replace(/<[^>]+>/g, '');
  assert(/at least 24 pages/.test(t) && /about 17/.test(t) && /Hardcover with 7 notes pages/.test(t) && /same as any hardcover \(\$69\.99\)/.test(t) && /paperback needs 32/.test(t), t);
  const h = oneCheckout(eds, 17).replace(/<[^>]+>/g, '');
  assert(/17 history pages \+ 7 notes pages = 24 pages/.test(h), 'label explains the page math');
  console.log('notes pages (checkout + order form): all checks passed');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
