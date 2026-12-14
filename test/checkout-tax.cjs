// Checks the Stripe tax settings sent by both checkouts. No network. Run: node test/checkout-tax.cjs
const assert = require('assert');
process.env.STRIPE_SECRET_KEY = 'sk_test_abc123';
process.env.BOOK_DIGITAL_LINK = 'https://buy.stripe.com/dig'; process.env.BOOK_DIGITAL_PRICE = '$19.99';
process.env.BOOK_HARDCOVER_LINK = 'https://buy.stripe.com/hc'; process.env.BOOK_HARDCOVER_PRICE = '$69.99';
const goals = require('../api/_goals');
goals.progressFor = async () => ({ levels: [{ have: 40 }] });
const sent = []; let failTax = false;
global.fetch = async (url, opt) => {
  url = String(url);
  const ok = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b) });
  if (url.includes('/rpc/accept_for_checkout')) return ok({ town: 'langbank-sk', email: 'a@b.ca', pages: 40, digital_emails: ['a@b.ca', 'c@d.ca'], addons: { tree: 'x', remembrance: { count: 100 } } });
  if (url.includes('/rest/v1/towns')) return ok([{ slug: 'langbank-sk', name: 'Langbank' }]);
  if (url.includes('api.stripe.com/v1/checkout/sessions')) {
    const p = new URLSearchParams(opt.body); sent.push(p);
    if (failTax && p.get('automatic_tax[enabled]')) return ok({ error: { message: 'tax not set up' } }, 400);
    return ok({ url: 'https://checkout.stripe.com/c/pay/x' });
  }
  return ok([]);
};
const book = require('../api/_book');
const run = (edition) => new Promise((resolve) => {
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end() { resolve(this); } };
  Promise.resolve(book({ url: `/api/book?checkout=1&a=0b1c2d3e-0000-4000-8000-000000000000&edition=${edition}`, headers: {}, method: 'GET' }, res)).catch((e) => resolve({ err: e }));
});
const codes = (p) => [...p.keys()].filter((k) => /tax_code/.test(k)).map((k) => p.get(k));
(async () => {
  let r = await run('digital');
  assert(!r.err && /checkout\.stripe\.com/.test(r.headers.Location || ''), 'digital sends buyer to Stripe: ' + JSON.stringify(r.headers) + (r.err || ''));
  let p = sent.pop();
  assert.equal(p.get('automatic_tax[enabled]'), 'true', 'digital: tax on');
  assert.deepEqual(codes(p), Array(3).fill('txcd_10302000'), 'digital book + both add-ons tagged as digital books');
  r = await run('hardcover'); p = sent.pop();
  assert.equal(p.get('automatic_tax[enabled]'), 'true', 'hardcover: tax on');
  assert.deepEqual(codes(p), Array(3).fill('txcd_99999999'), 'printed book + add-ons tagged as physical goods');
  failTax = true; sent.length = 0;
  r = await run('digital');
  assert(/checkout\.stripe\.com/.test(r.headers.Location || ''), 'buyer still reaches payment if Stripe refuses tax');
  assert.equal(sent.length, 2); assert(!sent[1].get('automatic_tax[enabled]'), 'second try has no tax');
  // older one-book checkout
  const bp = require('../api/_bookprice'); failTax = false; sent.length = 0;
  const qte = { priceCents: 6999, pages: 40, pod: 'x', costCents: 4000, worst: 'a' };
  await bp.checkoutUrl({ town: 't', townName: 'T', edition: 'hardcover', qte, site: 'https://x' });
  p = sent.pop(); assert.equal(p.get('automatic_tax[enabled]'), 'true'); assert.deepEqual(codes(p), ['txcd_99999999']);
  failTax = true; sent.length = 0;
  await bp.checkoutUrl({ town: 't', townName: 'T', edition: 'hardcover', qte, site: 'https://x' });
  assert.equal(sent.length, 2, 'older checkout also retries without tax');
  console.log('checkout tax: all checks passed');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
