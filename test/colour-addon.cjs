// Colour interior add-on: checkout line item + tax code, price tiers, digital refused, order records. No network. Run: node test/colour-addon.cjs
const assert = require('assert');
process.env.STRIPE_SECRET_KEY = 'sk_test_abc123';
process.env.BOOK_DIGITAL_LINK = 'https://buy.stripe.com/dig'; process.env.BOOK_DIGITAL_PRICE = '$19.99';
process.env.BOOK_HARDCOVER_LINK = 'https://buy.stripe.com/hc'; process.env.BOOK_HARDCOVER_PRICE = '$69.99';
process.env.BOOK_PAPERBACK_LINK = 'https://buy.stripe.com/pb'; process.env.BOOK_PAPERBACK_PRICE = '$44.99';
const goals = require('../api/_goals');
let have = 70; goals.progressFor = async () => ({ levels: [{ have }] });
const sent = [];
global.fetch = async (url, opt) => {
  url = String(url); const ok = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b) });
  if (url.includes('/rpc/accept_for_checkout')) return ok({ town: 'wapella-sk', email: 'a@b.ca', pages: have, digital_emails: [], addons: {} });
  if (url.includes('/rest/v1/towns')) return ok([{ slug: 'wapella-sk', name: 'Wapella' }]);
  if (url.includes('api.stripe.com/v1/checkout/sessions')) { sent.push(new URLSearchParams(opt.body)); return ok({ url: 'https://checkout.stripe.com/c/pay/x' }); }
  return ok([]);
};
const book = require('../api/_book');
const run = (q) => new Promise((resolve) => { const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() { resolve(this); } };
  Promise.resolve(book({ url: `/api/book?checkout=1&a=0b1c2d3e-0000-4000-8000-000000000000&${q}`, headers: {}, method: 'GET' }, res)).catch((e) => resolve({ err: e })); });
const items = (p) => { const o = []; for (let i = 0; p.get(`line_items[${i}][price_data][unit_amount]`); i++) o.push({ amt: p.get(`line_items[${i}][price_data][unit_amount]`), tax: p.get(`line_items[${i}][price_data][product_data][tax_code]`), name: p.get(`line_items[${i}][price_data][product_data][name]`) }); return o; };
(async () => {
  let r = await run('edition=paperback&colour=1'); assert(/checkout\.stripe\.com/.test(r.headers.Location)); let p = sent.pop(), it = items(p);
  assert.equal(it.length, 2); assert.equal(it[1].amt, '1799'); assert.equal(it[1].tax, 'txcd_99999999', 'printed goods tax code'); assert(/Colour interior/.test(it[1].name)); assert.equal(p.get('metadata[colour]'), '1');
  assert.equal(p.get('automatic_tax[enabled]'), 'true', 'tax on');
  have = 120; await run('edition=hardcover&colour=1'); it = items(sent.pop()); assert.equal(it[1].amt, '2599', 'Big Book price');
  have = 70; await run('edition=paperback'); p = sent.pop(); assert.equal(items(p).length, 1); assert(!p.get('metadata[colour]'), 'no colour unless asked');
  await run('edition=digital&colour=1'); p = sent.pop(); assert.equal(items(p).length, 1, 'digital never charged for colour'); assert(!p.get('metadata[colour]'));
  const m = require('module'), fs = require('fs'), path = require('path'); const gf = path.join(__dirname, '../api/_goals.js'); const gm = new m(gf, null); gm.filename = gf; gm.paths = m._nodeModulePaths(path.dirname(gf));
  gm._compile(fs.readFileSync(gf, 'utf8') + '\nmodule.exports.__t = { oneCheckout };', gf);
  const eds = [{ key: 'paperback', name: 'Paperback', price: '$44.99' }, { key: 'digital', name: 'Digital edition', price: '$19.99' }];
  assert(/\+\$17\.99/.test(gm.exports.__t.oneCheckout(eds, 70)) && /data-c="1799"/.test(gm.exports.__t.oneCheckout(eds, 70)));
  assert(/\+\$25\.99/.test(gm.exports.__t.oneCheckout(eds, 120)) && /data-c="2599"/.test(gm.exports.__t.oneCheckout(eds, 120)));
  console.log('colour add-on: all checks passed');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
