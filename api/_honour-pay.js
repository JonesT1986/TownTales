// POST /honour/checkout {id, email} → {url}: Stripe Checkout for one Honour Page, $9.99 once (Dec 23 2026; was a $29 Payment Link).
// The price lives here and nowhere else, so what the page says and what Stripe charges can't drift apart.
// The existing Stripe webhook (api function, stripe-webhook) marks the page paid from client_reference_id, as it did for the link.
const { SITE } = require('./_shell');
const bp = require('./_bookprice');
const PRICE_CENTS = 999, PRICE = '$9.99', PHOTOS = 5;

async function read(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw && req[Symbol.asyncIterator]) for await (const c of req) { raw += c; if (raw.length > 5000) break; }
  try { return JSON.parse(raw); } catch (e) { return {}; }
}
async function pay(req, res) {
  const out = (code, o) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify(o)); };
  if (req.method !== 'POST') return out(405, { error: 'POST only' });
  const b = await read(req), id = String(b.id || ''), email = String(b.email || '').trim();
  if (!/^hp_[a-f0-9]{24}$/.test(id) || !bp.stripeReady()) return out(400, { error: 'unavailable' });
  try {
    const base = {
      mode: 'payment', client_reference_id: id, success_url: SITE + '/honour/thanks',
      line_items: [{ quantity: 1, price_data: { currency: 'cad', unit_amount: PRICE_CENTS, product_data: { tax_code: 'txcd_10000000', name: 'Honour Page', description: `Their life story, up to ${PHOTOS} photos, video links and a certificate to print. Paid once, no subscription.` } } }],
      metadata: { honour: id },
    };
    base.cancel_url = /^\/[a-z0-9-]+\/remembrance\/[A-Za-z0-9._-]+\/honour$/.test(String(b.back || '')) ? SITE + b.back : SITE + '/honour-example';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length < 200) base.customer_email = email;
    const post = (body) => fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { Authorization: 'Bearer ' + String(process.env.STRIPE_SECRET_KEY).trim(), 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(bp.form(body)) }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) }));
    let s = await post({ ...base, automatic_tax: { enabled: 'true' } }); // same as the book checkout
    if (!s.ok || !s.j.url) { console.error('honour tax', String((s.j.error && s.j.error.message) || '').slice(0, 200)); s = await post(base); }
    if (!s.ok || !s.j.url) throw new Error('Stripe: ' + ((s.j.error && s.j.error.message) || 'no url'));
    return out(200, { url: s.j.url });
  } catch (e) { console.error('honour checkout', String(e.message || e).slice(0, 300)); return out(502, { error: 'unavailable' }); }
}
module.exports = pay;
Object.assign(module.exports, { PRICE, PHOTOS, PRICE_CENTS });
